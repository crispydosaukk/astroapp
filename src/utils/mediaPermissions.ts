import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Requests OS Microphone (and Camera for Video Calls) permissions before joining ZegoCloud WebRTC.
 */
export async function requestCallMediaPermissions(isVideo: boolean): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  try {
    const perms = isVideo
      ? [
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          PermissionsAndroid.PERMISSIONS.CAMERA,
        ]
      : [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];

    const res = await PermissionsAndroid.requestMultiple(perms);
    const micGranted =
      res[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
    const camGranted = !isVideo ||
      res[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED;
    return micGranted && camGranted;
  } catch {
    return false;
  }
}
