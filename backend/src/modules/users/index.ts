export const usersModuleMeta = {
  name: "users",
  basePath: "/api/v1/users",
  prismaModels: "User, Role, RolePermission",
  status: "foundation-ready" as const,
};