import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { NativeModules } from "react-native";
import type { OcrResult } from "rn-mlkit-ocr";
import { type OcrLine, parseSlip, type SlipDraft } from "./parseSlip";

const OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.8 };

/** Null when the person backs out. */
export async function pickSlip(from: "camera" | "library"): Promise<string | null> {
  if (from === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error("Allow camera access in Settings to photograph a slip.");
  }
  const result = await (from === "camera"
    ? ImagePicker.launchCameraAsync(OPTIONS)
    : ImagePicker.launchImageLibraryAsync(OPTIONS));
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

/** Reads the text on this phone. The image is not sent anywhere. */
export async function readSlip(uri: string): Promise<SlipDraft> {
  if (!NativeModules.RnMlkitOcr) {
    throw new Error("Reading slips doesn't work in Expo Go. Install the SplitIt app build, or type the items in.");
  }
  // Loaded late, because the module throws in Expo Go.
  const { recognizeText } = require("rn-mlkit-ocr") as { recognizeText: (uri: string) => Promise<OcrResult> };
  const result = await recognizeText(uri);
  const lines = result.blocks.flatMap((b) => b.lines).map((l): OcrLine => ({ text: l.text, ...l.frame }));
  return parseSlip(lines);
}

/* Slip photos stay on this phone, one file per saved bill. */

const folder = () => new Directory(Paths.document, "slips");
const fileFor = (spendId: string) => new File(folder(), `${spendId}.jpg`);

export async function keepSlip(uri: string, spendId: string): Promise<void> {
  folder().create({ intermediates: true, idempotent: true });
  await new File(uri).copy(fileFor(spendId));
}

export function savedSlip(spendId: string): string | null {
  const file = fileFor(spendId);
  return file.exists ? file.uri : null;
}

export function forgetSlip(spendId: string): void {
  const file = fileFor(spendId);
  if (file.exists) file.delete();
}
