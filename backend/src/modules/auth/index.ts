export const authModuleMeta = {
  name: "auth",
  basePath: "/api/v1/auth",
  prismaModels: "User, Role, Permission",
  status: "foundation-ready" as const,
};