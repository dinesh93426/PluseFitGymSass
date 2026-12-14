import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FitBoat",
    short_name: "FitBoat",
    description: "Gym operations, memberships, attendance, and member management.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#F4F5E9",
    theme_color: "#075B55",
    icons: [
      { src: "/icons/fitboat-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/fitboat-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/fitboat-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Attendance",
        short_name: "Attendance",
        description: "Open gym attendance",
        url: "/attendance",
        icons: [{ src: "/icons/fitboat-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Add member",
        short_name: "New member",
        description: "Add a gym member",
        url: "/members/new",
        icons: [{ src: "/icons/fitboat-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
