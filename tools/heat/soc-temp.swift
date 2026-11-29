// Prints the hottest SoC die sensor (°C) and the macOS thermal state, one line per sample:
//   <dieMaxC> <thermalState>      thermalState: 0 nominal, 1 fair, 2 serious, 3 critical
// Usage: soc-temp [intervalMs]    without an interval: one line, then exit.
// No sudo: the die sensors are IOKit HID services (vendor page 0xff00, usage 5) read through the
// IOHIDEventSystemClient symbols IOKit exports but does not declare; on Apple silicon their
// names are "PMU tdie<n>" / "PMU2 tdie<n>". Built and run by tools/heat/heat.mts.
import Foundation
import IOKit

@_silgen_name("IOHIDEventSystemClientCreate")
func IOHIDEventSystemClientCreate(_ allocator: CFAllocator?) -> Unmanaged<AnyObject>
@_silgen_name("IOHIDEventSystemClientSetMatching")
func IOHIDEventSystemClientSetMatching(_ client: AnyObject, _ matching: CFDictionary) -> Int32
@_silgen_name("IOHIDEventSystemClientCopyServices")
func IOHIDEventSystemClientCopyServices(_ client: AnyObject) -> Unmanaged<CFArray>?
@_silgen_name("IOHIDServiceClientCopyProperty")
func IOHIDServiceClientCopyProperty(_ service: AnyObject, _ key: CFString) -> Unmanaged<AnyObject>?
@_silgen_name("IOHIDServiceClientCopyEvent")
func IOHIDServiceClientCopyEvent(_ service: AnyObject, _ type: Int64, _ a: Int32, _ b: Int64) -> Unmanaged<AnyObject>?
@_silgen_name("IOHIDEventGetFloatValue")
func IOHIDEventGetFloatValue(_ event: AnyObject, _ field: Int32) -> Double

let temperatureEvent: Int64 = 15
let temperatureField: Int32 = 15 << 16

let client = IOHIDEventSystemClientCreate(kCFAllocatorDefault).takeRetainedValue()
_ = IOHIDEventSystemClientSetMatching(client, ["PrimaryUsagePage": 0xff00, "PrimaryUsage": 5] as CFDictionary)
let services = (IOHIDEventSystemClientCopyServices(client)?.takeRetainedValue() as? [AnyObject] ?? []).filter {
    let name = IOHIDServiceClientCopyProperty($0, "Product" as CFString)?.takeRetainedValue() as? String ?? ""
    return name.contains("tdie")
}

func sample() {
    var hottest = -1.0
    for service in services {
        guard let event = IOHIDServiceClientCopyEvent(service, temperatureEvent, 0, 0)?.takeRetainedValue() else { continue }
        let celsius = IOHIDEventGetFloatValue(event, temperatureField)
        if celsius > hottest && celsius < 150 { hottest = celsius }
    }
    print(String(format: "%.1f %d", hottest, ProcessInfo.processInfo.thermalState.rawValue))
    fflush(stdout)
}

if CommandLine.arguments.count > 1, let ms = UInt32(CommandLine.arguments[1]) {
    while true { sample(); usleep(ms * 1000) }
} else {
    sample()
}
