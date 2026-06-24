import "./globals.css";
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
      <body>{children}</body>
    </html>
  );
}
