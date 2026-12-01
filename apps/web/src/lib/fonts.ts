import { Geist, Geist_Mono } from "next/font/google";

/** The site's fonts, shared by the root layout and `global-error`, which replaces it and loads its own. */
export const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
export const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
