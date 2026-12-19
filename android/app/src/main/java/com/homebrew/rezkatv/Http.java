package com.homebrew.rezkatv;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.net.ConnectException;
import java.net.InetAddress;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.SSLException;

import okhttp3.Dns;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * HTTP-запити до сайту від імені застосунку — те саме, що робить фоновий сервіс на LG
 * (service/service.js), з тим самим JSON-контрактом:
 *   { url, method, headers, body }  →  { returnValue, status, body, setCookie, finalUrl }
 * Власний User-Agent і Cookie, ручні редиректи (щоб зібрати всі Set-Cookie)
 * і пошук адреси сайту через DNS-over-HTTPS.
 */
final class Http {
    private Http() {}

    private static final int MAX_HOPS = 5;

    private static final OkHttpClient CLIENT = new OkHttpClient.Builder()
            .dns(new DohDns())
            .followRedirects(false)
            .followSslRedirects(false)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .callTimeout(30, TimeUnit.SECONDS)
            .build();

    static String quote(String s) { return JSONObject.quote(s); }

    static String handle(String json) {
        JSONObject out = new JSONObject();
        String host = null;
        try {
            JSONObject p = new JSONObject(json);
            String url = p.optString("url", "");
            if (!url.startsWith("http://") && !url.startsWith("https://")) return fail("bad url");
            HttpUrl first = HttpUrl.parse(url);
            if (first == null) return fail("bad url");
            host = first.host();
            String method = p.optString("method", "GET");
            String body = p.isNull("body") ? null : p.optString("body", null);
            Map<String, String> headers = new LinkedHashMap<>();
            JSONObject h = p.optJSONObject("headers");
            if (h != null) {
                Iterator<String> it = h.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    headers.put(k, h.optString(k));
                }
            }
            List<String> setCookie = new ArrayList<>();
            for (int hops = 0; ; hops++) {
                Request.Builder rb = new Request.Builder().url(url);
                for (Map.Entry<String, String> e : headers.entrySet()) {
                    String k = e.getKey().toLowerCase();
                    // Стиснення й довжину тіла OkHttp веде сам.
                    if (k.equals("accept-encoding") || k.equals("content-length")) continue;
                    rb.header(e.getKey(), e.getValue());
                }
                RequestBody rbody = null;
                if (body != null && !method.equals("GET") && !method.equals("HEAD")) {
                    String ct = header(headers, "Content-Type");
                    rbody = RequestBody.create(body.getBytes("UTF-8"), ct == null ? null : MediaType.parse(ct));
                }
                rb.method(method, rbody);
                String loc, text;
                int status;
                List<String> sc;
                try (Response r = CLIENT.newCall(rb.build()).execute()) {
                    status = r.code();
                    sc = r.headers("Set-Cookie");
                    loc = r.header("Location");
                    text = r.body() == null ? "" : r.body().string();
                }
                setCookie.addAll(sc);
                if (status >= 300 && status < 400 && loc != null && hops < MAX_HOPS) {
                    HttpUrl next = HttpUrl.parse(url).resolve(loc);
                    if (next == null) break;
                    boolean keep = status == 307 || status == 308;
                    String cookie = mergeCookies(header(headers, "Cookie"), sc);
                    removeHeader(headers, "Cookie");
                    if (!cookie.isEmpty()) headers.put("Cookie", cookie);
                    if (!keep) {
                        removeHeader(headers, "Content-Type");
                        method = "GET";
                        body = null;
                    }
                    url = next.toString();
                    continue;
                }
                out.put("returnValue", true);
                out.put("status", status);
                out.put("body", text);
                out.put("setCookie", new JSONArray(setCookie));
                out.put("finalUrl", url);
                return out.toString();
            }
            return fail("bad redirect");
        } catch (IOException e) {
            if (host != null) DohDns.forget(host);   // наступна спроба спитає адресу заново
            return fail(describe(e));
        } catch (JSONException e) {
            return fail("bad json");
        }
    }

    // Тексти помилок у стилі Node.js, як від сервісу LG: сторінка розпізнає за ними блокування.
    private static String describe(IOException e) {
        String m = String.valueOf(e.getMessage());
        if (e instanceof UnknownHostException) return "ENOTFOUND " + m;
        if (e instanceof ConnectException) return "ECONNREFUSED " + m;
        if (e instanceof SSLException) return "certificate " + m;
        if (e instanceof SocketTimeoutException) return "timeout";
        if (e instanceof SocketException) return "ECONNRESET " + m;
        if (m.contains("not verified")) return "certificate " + m;
        return m;
    }

    private static String fail(String text) {
        try {
            return new JSONObject().put("returnValue", false).put("errorText", text).toString();
        } catch (JSONException e) {
            return "{\"returnValue\":false}";
        }
    }

    private static String header(Map<String, String> h, String name) {
        for (Map.Entry<String, String> e : h.entrySet()) if (e.getKey().equalsIgnoreCase(name)) return e.getValue();
        return null;
    }

    private static void removeHeader(Map<String, String> h, String name) {
        Iterator<Map.Entry<String, String>> it = h.entrySet().iterator();
        while (it.hasNext()) if (it.next().getKey().equalsIgnoreCase(name)) it.remove();
    }

    // Додає cookies із Set-Cookie до рядка заголовка Cookie (для редиректів).
    static String mergeCookies(String cookieHeader, List<String> setCookie) {
        LinkedHashMap<String, String> jar = new LinkedHashMap<>();
        if (cookieHeader != null) {
            for (String part : cookieHeader.split(";\\s*")) {
                int eq = part.indexOf('=');
                if (eq >= 1) jar.put(part.substring(0, eq), part.substring(eq + 1));
            }
        }
        for (String c : setCookie) {
            String p = c.split(";", 2)[0];
            int eq = p.indexOf('=');
            if (eq >= 1) jar.put(p.substring(0, eq).trim(), p.substring(eq + 1));
        }
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : jar.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append('=').append(e.getValue());
        }
        return sb.toString();
    }

    /**
     * DNS через HTTPS. Провайдери блокують сайт підміною DNS, тому адресу сайту
     * дізнаємося в Cloudflare (1.1.1.1), запасний варіант — Google (8.8.8.8).
     * З'єднання й перевірка сертифіката лишаються на справжнє ім'я сайту.
     * Якщо обидва сервіси мовчать, працює звичайний DNS пристрою.
     */
    static final class DohDns implements Dns {
        private static final String[] SERVERS = {
                "https://1.1.1.1/dns-query?type=A&name=",
                "https://8.8.8.8/resolve?type=A&name="
        };
        private static final long PAUSE_MS = 120_000;   // DoH не відповів зовсім — стільки його не чекаємо
        private static final Map<String, long[]> CACHE = new HashMap<>();   // ім'я → {ip, until}
        private static final Map<String, String> IPS = new HashMap<>();
        private static long downUntil = 0;

        private static final OkHttpClient DOH = new OkHttpClient.Builder()
                .connectTimeout(2, TimeUnit.SECONDS)
                .readTimeout(2, TimeUnit.SECONDS)
                .callTimeout(2500, TimeUnit.MILLISECONDS)
                .build();

        static synchronized void forget(String host) {
            CACHE.remove(host);
        }

        @Override
        public List<InetAddress> lookup(String host) throws UnknownHostException {
            if (host.matches("[\\d.]+") || host.indexOf(':') >= 0 || host.equals("localhost")) {
                return Dns.SYSTEM.lookup(host);
            }
            String known;
            synchronized (DohDns.class) {
                long[] c = CACHE.get(host);
                known = IPS.get(host);
                if (c != null && c[0] > System.currentTimeMillis() && known != null) return one(known);
                if (System.currentTimeMillis() < downUntil) {
                    return known != null ? one(known) : Dns.SYSTEM.lookup(host);
                }
            }
            boolean replied = false;
            for (String s : SERVERS) {
                try (Response r = DOH.newCall(new Request.Builder().url(s + host)
                        .header("Accept", "application/dns-json").build()).execute()) {
                    if (r.body() == null) continue;
                    JSONObject j = new JSONObject(r.body().string());
                    replied = true;
                    JSONArray a = j.optInt("Status", -1) == 0 ? j.optJSONArray("Answer") : null;
                    if (a == null) continue;
                    for (int i = 0; i < a.length(); i++) {
                        JSONObject x = a.getJSONObject(i);
                        String ip = x.optString("data");
                        if (x.optInt("type") == 1 && ip.matches("\\d+\\.\\d+\\.\\d+\\.\\d+")) {
                            long ttl = Math.min(Math.max(x.optLong("TTL", 300), 60), 3600);
                            synchronized (DohDns.class) {
                                CACHE.put(host, new long[]{System.currentTimeMillis() + ttl * 1000});
                                IPS.put(host, ip);
                            }
                            return one(ip);
                        }
                    }
                } catch (IOException | JSONException ignored) {
                    // пробуємо наступний сервіс
                }
            }
            synchronized (DohDns.class) {
                if (!replied) downUntil = System.currentTimeMillis() + PAUSE_MS;
            }
            // Краще стара відома адреса, ніж заглушка провайдера.
            if (known != null) return one(known);
            return Dns.SYSTEM.lookup(host);
        }

        private static List<InetAddress> one(String ip) throws UnknownHostException {
            return Collections.singletonList(InetAddress.getByName(ip));
        }
    }
}
