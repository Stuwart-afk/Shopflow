import * as Picker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
export async function pickPhoto(camera: boolean, inline = false) {
  if (camera && !(await Picker.requestCameraPermissionsAsync()).granted)
    throw new Error("Enable camera permission or select from the gallery.");
  const result = camera
    ? await Picker.launchCameraAsync({ mediaTypes: ["images"] })
    : await Picker.launchImageLibraryAsync({ mediaTypes: ["images"] });
  if (result.canceled) return;
  const asset = result.assets[0];
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > 1440)
    ctx.resize(asset.width > asset.height ? { width: 1440 } : { height: 1440 });
  const image = await ctx.renderAsync();
  const jpg = await image.saveAsync({
    format: SaveFormat.JPEG,
    base64: inline,
    compress: inline ? 0.72 : 0.8,
  });
  if (inline) {
    if (!jpg.base64 || jpg.base64.length > 1599900)
      throw new Error("Choose a smaller photo.");
    return "data:image/jpeg;base64," + jpg.base64;
  }
  return jpg.uri;
}
