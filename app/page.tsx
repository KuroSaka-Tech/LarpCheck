import { LarpwareApp } from "@/components/larpware-app";

export default function Home() {
  return (
    <LarpwareApp extensionDownloadUrl={process.env.NEXT_PUBLIC_EXTENSION_DOWNLOAD_URL} />
  );
}
