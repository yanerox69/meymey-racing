import { Baloo_2 } from "next/font/google";
import "./globals.css";

const baloo = Baloo_2({ subsets: ["latin"], variable: "--font-baloo" });

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${baloo.variable} antialiased`}>
      <body>
        {children}
        <footer className="p-4 text-sm font-semibold text-[#3a2a5a]">
          Map: © <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Satellite: Sentinel-2 cloudless 2016 by EOX.{" "}
          <a className="underline" href="/sites/super-f1/CREDITOS.md">Credits</a>
        </footer>
      </body>
    </html>
  );
}