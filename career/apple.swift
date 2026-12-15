import Foundation
import FoundationModels

@main struct Generate {
    static func main() async throws {
        guard SystemLanguageModel.default.isAvailable else {
            throw NSError(domain: "Apple Intelligence unavailable", code: 1)
        }
        let prompt = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)
        let reply = try await LanguageModelSession().respond(to: prompt)
        print(reply.content)
    }
}
