import "./globals.css";
import { Nav } from "@/app/components/Nav";

export const metadata = {
  title: "Investment OS",
  description: "Personal investment second brain",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Nav />
        {children}
      </body>
    </html>
  );
}
