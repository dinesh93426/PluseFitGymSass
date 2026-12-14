import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FitBoat Admin",
    short_name: "FitBoat Admin",
    description: "Secure administration for the FitBoat platform.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#F5F8F6",
    theme_color: "#123C43",
    icons: [
      {
        src: "/icons/fitboat-admin-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/fitboat-admin-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/fitboat-admin-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Gym organizations",
        short_name: "Organizations",
        description: "Manage gym organizations",
        url: "/organizations",
        icons: [{ src: "/icons/fitboat-admin-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Credits",
        short_name: "Credits",
        description: "Review platform credit balances",
        url: "/credits",
        icons: [{ src: "/icons/fitboat-admin-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
