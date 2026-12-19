import UIKit
import WebKit

/**
 * Оболонка: вбудований браузер (WKWebView) з тим самим інтерфейсом, що й на телевізорах (тека app/).
 * Запити до сайту сторінка передає сюди через міст RezkaIOS, бо сама вона не може
 * ставити свої cookies, User-Agent і обходити блокування DNS.
 */
final class WebViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var web: WKWebView!

    // Міст для сторінки: той самий набір методів, що й RezkaAndroid на Android.
    private static let bridgeJS = """
    (function(){
      var h = window.webkit.messageHandlers.rz;
      window.RezkaIOS = {
        request: function (id, json) { h.postMessage({ cmd: 'request', id: id, json: json }); },
        keepAwake: function (on) { h.postMessage({ cmd: 'keepAwake', on: !!on }); },
        exit: function () {},
        isTouch: function () { return true; }
      };
      // Поки відео грає, екран не гасне.
      function s() { var v = document.querySelector('video'); window.RezkaIOS.keepAwake(!!v && !v.paused && !v.ended); }
      ['play', 'playing', 'pause', 'ended', 'emptied'].forEach(function (e) { document.addEventListener(e, s, true); });
    })();
    """

    override func loadView() {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.allowsAirPlayForMediaPlayback = true
        cfg.allowsPictureInPictureMediaPlayback = true
        let uc = WKUserContentController()
        uc.add(WeakHandler(self), name: "rz")
        uc.addUserScript(WKUserScript(source: Self.bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if DEBUG
        // Консоль і помилки сторінки — у системний журнал (xcrun simctl spawn booted log stream).
        uc.addUserScript(WKUserScript(source: """
        (function(){var h=window.webkit.messageHandlers.rz,o=console.log;
        console.log=function(){try{h.postMessage({cmd:'log',msg:[].slice.call(arguments).map(String).join(' ')});}catch(e){}o.apply(console,arguments);};
        window.addEventListener('error',function(e){console.log('ERROR',e.message,e.filename,e.lineno);});})();
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #endif
        cfg.userContentController = uc

        web = WKWebView(frame: .zero, configuration: cfg)
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsBackForwardNavigationGestures = false
        web.navigationDelegate = self
        web.uiDelegate = self
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }   // Safari → Розробка → симулятор
        #endif
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        guard let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "app") else { return }
        web.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
    }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let m = message.body as? [String: Any], let cmd = m["cmd"] as? String else { return }
        switch cmd {
        case "request":
            guard let id = m["id"] as? String, let json = m["json"] as? String else { return }
            Task {
                let res = await Http.handle(json)
                let js = "window.__rzNativeCb&&window.__rzNativeCb(\(Http.quote(id)),\(res))"
                await MainActor.run { self.web.evaluateJavaScript(js) }
            }
        case "log":
            NSLog("[web] %@", m["msg"] as? String ?? "")
        case "keepAwake":
            UIApplication.shared.isIdleTimerDisabled = (m["on"] as? Bool) ?? false
        default:
            break
        }
    }

    // Сторінку з диска не підміняє ніщо інше: зовнішні посилання відкриваються в Safari.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, url.isFileURL || url.scheme == "about" {
            decisionHandler(.allow)
        } else {
            if let url = action.request.url, action.targetFrame?.isMainFrame ?? true { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }
    }

    // Процес сторінки завершився (бракувало пам'яті) — відкриваємо її заново; стан лежить у localStorage.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

/// WKUserContentController тримає обробник сильним посиланням; посередник не дає утворитися циклу.
@MainActor
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(uc, didReceive: message)
    }
}
