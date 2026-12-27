// For tools/mac-follow.py on a Mac runner: what is written on the screen and where, and a click there.
//   mac-screen read <picture>    one JSON line per piece of text: its words, each with the middle of its box (0 to 1, from the top left)
//   mac-screen click <x> <y>     a mouse click at that part of the main screen
import CoreGraphics
import Foundation
import Vision

let args = CommandLine.arguments
if args.count == 3 && args[1] == "read" {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(url: URL(fileURLWithPath: args[2]), options: [:]).perform([request])
    for seen in request.results ?? [] {
        guard let best = seen.topCandidates(1).first else { continue }
        var words: [[String: Any]] = []
        for word in best.string.split(separator: " ") {
            let box = (try? best.boundingBox(for: word.startIndex..<word.endIndex))?.boundingBox ?? seen.boundingBox
            words.append(["w": String(word), "x": Double(box.midX), "y": Double(1 - box.midY)])
        }
        let line = try JSONSerialization.data(withJSONObject: ["words": words])
        print(String(data: line, encoding: .utf8)!)
    }
} else if args.count == 4 && args[1] == "click", let x = Double(args[2]), let y = Double(args[3]) {
    let screen = CGDisplayBounds(CGMainDisplayID())
    let at = CGPoint(x: screen.minX + screen.width * CGFloat(x), y: screen.minY + screen.height * CGFloat(y))
    for kind in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        CGEvent(mouseEventSource: nil, mouseType: kind, mouseCursorPosition: at, mouseButton: .left)?.post(tap: .cghidEventTap)
        usleep(150_000)
    }
    print("clicked at \(Int(at.x)), \(Int(at.y)); allowed to click: \(CGPreflightPostEventAccess())")
} else {
    print("read <picture> | click <x> <y>")
    exit(2)
}
