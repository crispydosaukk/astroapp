import Foundation
import UIKit
import AVFoundation
import AudioToolbox

/**
 * Prevents iOS idle screen sleep, keeps VoIP/WebRTC AVAudioSession active with speaker/Bluetooth routing,
 * and provides native outgoing ringback, incoming ringtone, and call-connected chimes matching Android.
 */
@objc(CallKeepAlive)
final class CallKeepAlive: NSObject {
  private var isCallActive = false
  private var isSoundLoopActive = false
  private var audioPlayer: AVAudioPlayer?
  private var loopTimer: Timer?
  private var cueCleanupWorkItem: DispatchWorkItem?
  private var cachedRingbackData: Data?
  private var cachedIncomingData: Data?
  private var cachedConnectedCueData: Data?
  private var observers: [NSObjectProtocol] = []

  override init() {
    super.init()
    let nc = NotificationCenter.default
    observers.append(
      nc.addObserver(
        forName: UIApplication.didBecomeActiveNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        guard let self = self, self.isCallActive else { return }
        UIApplication.shared.isIdleTimerDisabled = true
        self.configureCallAudioSession(active: true, forRingback: false)
      }
    )
    observers.append(
      nc.addObserver(
        forName: UIApplication.willTerminateNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        guard let self = self else { return }
        self.isCallActive = false
        self.stopCallSoundsInternal()
        UIApplication.shared.isIdleTimerDisabled = false
        self.configureCallAudioSession(active: false, forRingback: false)
      }
    )
  }

  deinit {
    for token in observers {
      NotificationCenter.default.removeObserver(token)
    }
    observers.removeAll()
    stopCallSoundsInternal()
  }

  @objc(setCallActive:resolver:rejecter:)
  func setCallActive(
    _ active: Bool,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self else {
        resolve(false)
        return
      }
      self.isCallActive = active
      UIApplication.shared.isIdleTimerDisabled = active
      self.configureCallAudioSession(active: active, forRingback: false)
      resolve(true)
    }
  }

  @objc(startOutgoingRingback:rejecter:)
  func startOutgoingRingback(
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self else {
        resolve(false)
        return
      }
      self.stopCallSoundsInternal()
      self.configureCallAudioSession(active: true, forRingback: true)
      self.isSoundLoopActive = true

      if self.cachedRingbackData == nil {
        self.cachedRingbackData = Self.makeChordWavData(
          frequencies: [440.0, 480.0],
          durationSec: 1.45,
          amplitude: 0.48
        )
      }

      let playOnce = { [weak self] in
        guard let self = self, self.isSoundLoopActive, let data = self.cachedRingbackData else { return }
        self.configureCallAudioSession(active: true, forRingback: true)
        self.playWavData(data, volume: 0.95)
      }

      playOnce()
      let timer = Timer(timeInterval: 3.6, repeats: true) { _ in
        playOnce()
      }
      RunLoop.main.add(timer, forMode: .common)
      self.loopTimer = timer
      resolve(true)
    }
  }

  @objc(startIncomingRingtone:rejecter:)
  func startIncomingRingtone(
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self else {
        resolve(false)
        return
      }
      self.stopCallSoundsInternal()
      self.configureCallAudioSession(active: true, forRingback: true)
      self.isSoundLoopActive = true

      if self.cachedIncomingData == nil {
        self.cachedIncomingData = Self.makeChordWavData(
          frequencies: [523.25, 659.25, 783.99],
          durationSec: 1.25,
          amplitude: 0.52
        )
      }

      let playOnce = { [weak self] in
        guard let self = self, self.isSoundLoopActive, let data = self.cachedIncomingData else { return }
        self.configureCallAudioSession(active: true, forRingback: true)
        self.playWavData(data, volume: 0.98)
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
      }

      playOnce()
      let timer = Timer(timeInterval: 2.6, repeats: true) { _ in
        playOnce()
      }
      RunLoop.main.add(timer, forMode: .common)
      self.loopTimer = timer
      resolve(true)
    }
  }

  @objc(playCallConnectedCue:rejecter:)
  func playCallConnectedCue(
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self else {
        resolve(false)
        return
      }
      self.stopCallSoundsInternal()
      self.configureCallAudioSession(active: true, forRingback: false)

      if self.cachedConnectedCueData == nil {
        self.cachedConnectedCueData = Self.makeTwoStepChimeWavData(
          firstFreq: 587.33,
          secondFreq: 880.0,
          durationSec: 0.26,
          amplitude: 0.45
        )
      }

      if let data = self.cachedConnectedCueData {
        self.playWavData(data, volume: 0.9)
        let work = DispatchWorkItem { [weak self] in
          guard let self = self, !self.isSoundLoopActive else { return }
          self.audioPlayer?.stop()
          self.audioPlayer = nil
        }
        self.cueCleanupWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.36, execute: work)
      }
      resolve(true)
    }
  }

  @objc(stopCallSounds:rejecter:)
  func stopCallSounds(
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { [weak self] in
      self?.stopCallSoundsInternal()
      resolve(true)
    }
  }

  private func stopCallSoundsInternal() {
    isSoundLoopActive = false
    loopTimer?.invalidate()
    loopTimer = nil
    cueCleanupWorkItem?.cancel()
    cueCleanupWorkItem = nil
    audioPlayer?.stop()
    audioPlayer = nil
  }

  private func hasExternalAudioRoute() -> Bool {
    let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
    return outputs.contains { out in
      out.portType == .bluetoothA2DP ||
      out.portType == .bluetoothHFP ||
      out.portType == .bluetoothLE ||
      out.portType == .headphones ||
      out.portType == .usbAudio
    }
  }

  private func configureCallAudioSession(active: Bool, forRingback: Bool) {
    let session = AVAudioSession.sharedInstance()
    if active {
      do {
        try session.setCategory(
          .playAndRecord,
          mode: forRingback ? .default : .voiceChat,
          options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .mixWithOthers]
        )
        try session.setActive(true)
      } catch {
        // Fallback to .playback when microphone permission isn't granted yet during outgoing ringback
        try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)
      }
      if !hasExternalAudioRoute() {
        try? session.overrideOutputAudioPort(.speaker)
      }
    } else if !isSoundLoopActive {
      try? session.overrideOutputAudioPort(.none)
      try? session.setActive(false, options: [.notifyOthersOnDeactivation])
    }
  }

  private func playWavData(_ data: Data, volume: Float) {
    do {
      audioPlayer?.stop()
      let player = try AVAudioPlayer(data: data)
      player.volume = volume
      player.prepareToPlay()
      player.play()
      audioPlayer = player
    } catch {
      audioPlayer = nil
    }
  }

  private static func makeChordWavData(
    frequencies: [Double],
    durationSec: Double,
    amplitude: Double
  ) -> Data {
    let sampleRate = 22050
    let frameCount = max(1, Int(Double(sampleRate) * durationSec))
    let fadeSamples = min(frameCount / 4, Int(Double(sampleRate) * 0.02))
    let norm = frequencies.isEmpty ? 1.0 : 1.0 / Double(frequencies.count)
    var pcm = [Int16](repeating: 0, count: frameCount)

    for i in 0..<frameCount {
      let t = Double(i) / Double(sampleRate)
      var sample = 0.0
      for f in frequencies {
        sample += sin(2.0 * Double.pi * f * t)
      }
      sample *= norm * amplitude

      if fadeSamples > 0 {
        if i < fadeSamples {
          sample *= Double(i) / Double(fadeSamples)
        } else if i >= frameCount - fadeSamples {
          sample *= Double(frameCount - i) / Double(fadeSamples)
        }
      }

      let clamped = max(-1.0, min(1.0, sample))
      pcm[i] = Int16(clamped * Double(Int16.max))
    }

    return wrapPcmAsWav(pcm: pcm, sampleRate: sampleRate)
  }

  private static func makeTwoStepChimeWavData(
    firstFreq: Double,
    secondFreq: Double,
    durationSec: Double,
    amplitude: Double
  ) -> Data {
    let sampleRate = 22050
    let frameCount = max(1, Int(Double(sampleRate) * durationSec))
    let split = frameCount / 2
    let fadeSamples = min(split / 3, Int(Double(sampleRate) * 0.015))
    var pcm = [Int16](repeating: 0, count: frameCount)

    for i in 0..<frameCount {
      let t = Double(i) / Double(sampleRate)
      let freq = i < split ? firstFreq : secondFreq
      var sample = sin(2.0 * Double.pi * freq * t) * amplitude

      if fadeSamples > 0 {
        if i < fadeSamples {
          sample *= Double(i) / Double(fadeSamples)
        } else if i >= frameCount - fadeSamples {
          sample *= Double(frameCount - i) / Double(fadeSamples)
        }
      }

      let clamped = max(-1.0, min(1.0, sample))
      pcm[i] = Int16(clamped * Double(Int16.max))
    }

    return wrapPcmAsWav(pcm: pcm, sampleRate: sampleRate)
  }

  private static func wrapPcmAsWav(pcm: [Int16], sampleRate: Int) -> Data {
    let dataSize = UInt32(pcm.count * 2)
    let riffSize = UInt32(36) + dataSize
    let byteRate = UInt32(sampleRate * 2)
    var data = Data(capacity: 44 + Int(dataSize))

    func appendLE(_ value: UInt32) {
      var le = value.littleEndian
      withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
    }
    func appendLE(_ value: UInt16) {
      var le = value.littleEndian
      withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
    }

    data.append(contentsOf: [0x52, 0x49, 0x46, 0x46]) // "RIFF"
    appendLE(riffSize)
    data.append(contentsOf: [0x57, 0x41, 0x56, 0x45]) // "WAVE"
    data.append(contentsOf: [0x66, 0x6D, 0x74, 0x20]) // "fmt "
    appendLE(UInt32(16)) // PCM chunk size
    appendLE(UInt16(1))  // PCM format
    appendLE(UInt16(1))  // Mono
    appendLE(UInt32(sampleRate))
    appendLE(byteRate)
    appendLE(UInt16(2))  // Block align
    appendLE(UInt16(16)) // Bits per sample
    data.append(contentsOf: [0x64, 0x61, 0x74, 0x61]) // "data"
    appendLE(dataSize)

    pcm.withUnsafeBufferPointer { ptr in
      for sample in ptr {
        var le = sample.littleEndian
        withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
      }
    }
    return data
  }
}
