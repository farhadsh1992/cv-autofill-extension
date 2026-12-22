import AppKit

final class Updater: NSObject, NSApplicationDelegate {
    var busy = false
    func application(_ application: NSApplication, open urls: [URL]) {
        guard !busy, let url = urls.first, url.scheme == "cvautofill-update",
              url.host == "install",
              url.path.range(of: #"^/[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$"#, options: .regularExpression) != nil else { return }
        busy = true
        let version = String(url.path.dropFirst())
        let alert = NSAlert()
        alert.messageText = "Install CV AutoFill B \(version)?"
        alert.informativeText = "Download release v\(version) from github.com/farhadsh1992/cv-autofill-extension, check its SHA-256, replace the installed copy used by Orion and Ishtar, and sign and replace the Safari app."
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Install")
        NSApp.activate(ignoringOtherApps: true)
        guard alert.runModal() == .alertSecondButtonReturn else { NSApp.terminate(nil); return }
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/bash")
        task.arguments = [Bundle.main.path(forResource: "update-mac", ofType: "sh")!, version]
        let log = Pipe()
        task.standardError = log
        task.standardOutput = log
        let result = NSAlert()
        do {
            try task.run()
            let output = log.fileHandleForReading.readDataToEndOfFile()
            task.waitUntilExit()
            result.messageText = task.terminationStatus == 0 ? "Installed B \(version)" : "Update incomplete"
            result.informativeText = task.terminationStatus == 0 ? "Restart Safari and Ishtar, and reload the extension in Orion." : String(decoding: output.suffix(600), as: UTF8.self)
        } catch { result.messageText = error.localizedDescription }
        result.runModal()
        NSApp.terminate(nil)
    }
}
let app = NSApplication.shared
let delegate = Updater()
app.delegate = delegate
app.run()
