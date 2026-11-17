import type { MetadataRoute } from "next";
import { appManifest } from "./app-manifest";

/** Lets the site be added to a phone's home screen and open like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return appManifest();
}
