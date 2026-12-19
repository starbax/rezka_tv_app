import Foundation
import Network

/**
 * HTTP-запити до сайту від імені застосунку — те саме, що робить фоновий сервіс на LG
 * (service/fetch.js), з тим самим JSON-контрактом:
 *   { url, method, headers, body }  →  { returnValue, status, body, setCookie, finalUrl }
 * Власний User-Agent і Cookie, ручні редиректи (щоб зібрати всі Set-Cookie).
 */
enum Http {
    private static let maxHops = 5

    /**
     * DNS через HTTPS для всіх з'єднань застосунку. Провайдери блокують сайт підміною DNS,
     * тож якщо DNS мережі не зашифрований, адресу питаємо в Cloudflare (1.1.1.1).
     * Перевірка сертифіката лишається на справжнє ім'я сайту.
     */
    static func enableEncryptedDNS() {
        guard let doh = URL(string: "https://cloudflare-dns.com/dns-query") else { return }
        NWParameters.PrivacyContext.default.requireEncryptedNameResolution(
            true,
            fallbackResolver: .https(doh, serverAddresses: [
                .hostPort(host: "1.1.1.1", port: 443),
                .hostPort(host: "1.0.0.1", port: 443),
            ]))
    }

    private final class NoRedirects: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)   // редиректи ведемо самі
        }
    }

    // Cookies веде сторінка (вони в localStorage), тож система їх не зберігає й не додає.
    private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.httpCookieAcceptPolicy = .never
        c.urlCache = nil
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.timeoutIntervalForRequest = 20
        c.timeoutIntervalForResource = 30
        return URLSession(configuration: c, delegate: NoRedirects(), delegateQueue: nil)
    }()

    static func quote(_ s: String) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: [s]), let a = String(data: d, encoding: .utf8) else { return "\"\"" }
        return String(a.dropFirst().dropLast())
    }

    static func handle(_ json: String) async -> String {
        guard let data = json.data(using: .utf8),
              let p = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return fail("bad json") }
        guard var url = URL(string: p["url"] as? String ?? ""), url.scheme == "http" || url.scheme == "https" else {
            return fail("bad url")
        }
        var method = p["method"] as? String ?? "GET"
        var body = p["body"] as? String
        var headers: [String: String] = [:]
        for (k, v) in p["headers"] as? [String: Any] ?? [:] { headers[k] = "\(v)" }
        var setCookie: [String] = []

        for hops in 0... {
            var req = URLRequest(url: url)
            req.httpMethod = method
            for (k, v) in headers {
                let lk = k.lowercased()
                if lk == "accept-encoding" || lk == "content-length" { continue }   // це веде система
                req.setValue(v, forHTTPHeaderField: k)
            }
            if let body, method != "GET", method != "HEAD" { req.httpBody = body.data(using: .utf8) }

            let text: String, status: Int, sc: [String], loc: String?
            do {
                let (d, r) = try await session.data(for: req)
                guard let h = r as? HTTPURLResponse else { return fail("bad response") }
                status = h.statusCode
                sc = cookies(of: h, url: url)
                loc = h.value(forHTTPHeaderField: "Location")
                text = String(data: d, encoding: .utf8) ?? String(decoding: d, as: UTF8.self)
            } catch {
                return fail(describe(error, host: url.host ?? ""))
            }
            setCookie += sc
            if (300..<400).contains(status), let loc, hops < maxHops {
                guard let next = URL(string: loc, relativeTo: url)?.absoluteURL else { break }
                let cookie = mergeCookies(header(headers, "Cookie"), sc)
                removeHeader(&headers, "Cookie")
                if !cookie.isEmpty { headers["Cookie"] = cookie }
                if status != 307 && status != 308 {
                    removeHeader(&headers, "Content-Type")
                    method = "GET"
                    body = nil
                }
                url = next
                continue
            }
            return encode([
                "returnValue": true,
                "status": status,
                "body": text,
                "setCookie": setCookie,
                "finalUrl": url.absoluteString,
            ])
        }
        return fail("bad redirect")
    }

    // Set-Cookie у вигляді «ім'я=значення» (видалене cookie — з порожнім значенням, сторінка його прибере).
    private static func cookies(of r: HTTPURLResponse, url: URL) -> [String] {
        var fields: [String: String] = [:]
        for (k, v) in r.allHeaderFields { fields["\(k)"] = "\(v)" }
        return HTTPCookie.cookies(withResponseHeaderFields: fields, for: url).map { c in
            if let exp = c.expiresDate, exp < Date() { return c.name + "=" }
            return c.name + "=" + c.value
        }
    }

    // Тексти помилок у стилі Node.js, як від сервісу LG: сторінка розпізнає за ними блокування.
    private static func describe(_ error: Error, host: String) -> String {
        guard let e = error as? URLError else { return error.localizedDescription }
        switch e.code {
        case .cannotFindHost, .dnsLookupFailed: return "ENOTFOUND " + host
        case .cannotConnectToHost: return "ECONNREFUSED " + host
        case .serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateHasUnknownRoot,
             .serverCertificateNotYetValid, .secureConnectionFailed, .clientCertificateRejected:
            return "certificate " + e.localizedDescription
        case .timedOut: return "timeout"
        case .networkConnectionLost: return "ECONNRESET " + host
        default: return e.localizedDescription
        }
    }

    private static func fail(_ text: String) -> String {
        encode(["returnValue": false, "errorText": text])
    }

    private static func encode(_ o: [String: Any]) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) else {
            return "{\"returnValue\":false}"
        }
        // JSON вставляється в JavaScript як є; ці два символи там не можна лишати без екранування.
        return s.replacingOccurrences(of: "\u{2028}", with: "\\u2028").replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }

    private static func header(_ h: [String: String], _ name: String) -> String? {
        h.first { $0.key.caseInsensitiveCompare(name) == .orderedSame }?.value
    }

    private static func removeHeader(_ h: inout [String: String], _ name: String) {
        for k in h.keys where k.caseInsensitiveCompare(name) == .orderedSame { h.removeValue(forKey: k) }
    }

    // Додає cookies із Set-Cookie до рядка заголовка Cookie (для редиректів).
    static func mergeCookies(_ cookieHeader: String?, _ setCookie: [String]) -> String {
        var names: [String] = [], jar: [String: String] = [:]
        func put(_ pair: Substring) {
            guard let eq = pair.firstIndex(of: "="), eq > pair.startIndex else { return }
            let k = pair[..<eq].trimmingCharacters(in: .whitespaces), v = String(pair[pair.index(after: eq)...])
            if jar[k] == nil { names.append(k) }
            jar[k] = v
        }
        for part in (cookieHeader ?? "").split(separator: ";") { put(part.drop { $0 == " " }) }
        for c in setCookie { put(c.split(separator: ";", maxSplits: 1).first ?? "") }
        return names.filter { !(jar[$0] ?? "").isEmpty }.map { $0 + "=" + jar[$0]! }.joined(separator: "; ")
    }
}
