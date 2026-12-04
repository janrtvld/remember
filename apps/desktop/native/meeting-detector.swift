import AppKit
import CoreAudio
import Darwin
import Foundation

// Reports which apps are using microphone input.
//
// macOS 14.4+ exposes one CoreAudio "process object" per audio client, including
// whether it is running input. Reading this metadata does not require microphone
// permission and does not open the microphone. Each change is written to stdout as
// one JSON line with the complete current set:
//   {"apps":[{"bundleId":"us.zoom.xos","name":"zoom.us","pid":123}]}
// Remember decides what counts as a meeting; this helper only attributes input.

private let rememberPid = getppid()

private func propertyAddress(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(
    mSelector: selector,
    mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain
  )
}

private func processObjects() -> [AudioObjectID] {
  var address = propertyAddress(kAudioHardwarePropertyProcessObjectList)
  var size: UInt32 = 0
  let system = AudioObjectID(kAudioObjectSystemObject)
  guard AudioObjectGetPropertyDataSize(system, &address, 0, nil, &size) == noErr, size > 0 else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &address, 0, nil, &size, &ids) == noErr else { return [] }
  return ids
}

private func readUInt32(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> UInt32? {
  var address = propertyAddress(selector)
  var size = UInt32(MemoryLayout<UInt32>.size)
  var value: UInt32 = 0
  return AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value) == noErr ? value : nil
}

private func readPid(_ object: AudioObjectID) -> pid_t? {
  var address = propertyAddress(kAudioProcessPropertyPID)
  var size = UInt32(MemoryLayout<pid_t>.size)
  var value: pid_t = -1
  guard AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value) == noErr, value > 0 else { return nil }
  return value
}

private func readBundleId(_ object: AudioObjectID) -> String? {
  var address = propertyAddress(kAudioProcessPropertyBundleID)
  var size = UInt32(MemoryLayout<CFString?>.size)
  var value: Unmanaged<CFString>?
  guard AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value) == noErr,
    let string = value?.takeRetainedValue() as String?, !string.isEmpty
  else { return nil }
  return string
}

private func parentPid(of pid: pid_t) -> pid_t? {
  var info = proc_bsdinfo()
  let size = Int32(MemoryLayout<proc_bsdinfo>.size)
  guard proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, size) == size else { return nil }
  return pid_t(info.pbi_ppid)
}

// Safari and other WebKit clients capture through XPC services whose parent is
// launchd, so the parent chain alone cannot find the app. macOS tracks the app
// responsible for such services; resolve it when the symbol is available.
private typealias ResponsiblePidFunction = @convention(c) (pid_t) -> pid_t
private let responsiblePidFunction: ResponsiblePidFunction? = {
  guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "responsibility_get_pid_responsible_for_pid")
  else { return nil }
  return unsafeBitCast(symbol, to: ResponsiblePidFunction.self)
}()

private func ancestry(of pid: pid_t) -> [pid_t] {
  var chain: [pid_t] = []
  var current = pid
  for _ in 0..<16 {
    guard current > 1, !chain.contains(current) else { break }
    chain.append(current)
    guard let parent = parentPid(of: current) else { break }
    current = parent
  }
  return chain
}

private func userFacingApp(for pid: pid_t) -> NSRunningApplication? {
  var candidates = ancestry(of: pid)
  if let responsible = responsiblePidFunction?(pid), responsible > 1, responsible != pid {
    candidates.append(contentsOf: ancestry(of: responsible))
  }
  return candidates
    .lazy
    .compactMap { NSRunningApplication(processIdentifier: $0) }
    .first { $0.activationPolicy == .regular }
}

private func belongsToRemember(_ pid: pid_t) -> Bool {
  if pid == rememberPid || ancestry(of: pid).contains(rememberPid) { return true }
  if let responsible = responsiblePidFunction?(pid), responsible > 1 {
    return responsible == rememberPid || ancestry(of: responsible).contains(rememberPid)
  }
  return false
}

private struct InputApp: Equatable {
  let bundleId: String
  let name: String
  let pid: pid_t
}

private func currentInputApps() -> [InputApp] {
  var apps: [String: InputApp] = [:]
  for object in processObjects() {
    guard readUInt32(object, kAudioProcessPropertyIsRunningInput) ?? 0 != 0, let pid = readPid(object) else { continue }
    if belongsToRemember(pid) { continue }
    let owner = userFacingApp(for: pid)
    let bundleId = owner?.bundleIdentifier ?? readBundleId(object) ?? "pid.\(pid)"
    if apps[bundleId] != nil { continue }
    let name = owner?.localizedName ?? NSRunningApplication(processIdentifier: pid)?.localizedName ?? bundleId
    apps[bundleId] = InputApp(bundleId: bundleId, name: name, pid: owner?.processIdentifier ?? pid)
  }
  return apps.values.sorted { $0.bundleId < $1.bundleId }
}

private let queue = DispatchQueue(label: "computer.remember.app.meeting-detector")
private var lastReported: [InputApp]?

private func report() {
  let apps = currentInputApps()
  guard apps != lastReported else { return }
  lastReported = apps
  let payload: [String: Any] = [
    "apps": apps.map { ["bundleId": $0.bundleId, "name": $0.name, "pid": Int($0.pid)] }
  ]
  guard let data = try? JSONSerialization.data(withJSONObject: payload),
    let line = String(data: data, encoding: .utf8)
  else { return }
  print(line)
  fflush(stdout)
}

private func poll() {
  report()
  queue.asyncAfter(deadline: .now() + 1) { poll() }
}

// The process list changes when a client appears or disappears; input running
// state changes are not delivered reliably, so a one-second poll covers them.
var listAddress = propertyAddress(kAudioHardwarePropertyProcessObjectList)
AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &listAddress, queue) { _, _ in report() }

// Stop when Remember exits, even if it could not terminate this helper.
let parentWatch = DispatchSource.makeProcessSource(identifier: rememberPid, eventMask: .exit, queue: queue)
parentWatch.setEventHandler { exit(0) }
parentWatch.resume()
signal(SIGPIPE, SIG_IGN)

queue.async { poll() }
dispatchMain()
