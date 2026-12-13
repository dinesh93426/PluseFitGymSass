export const organizationsModuleMeta = {
  name: "organizations",
  basePath: "/api/v1/organizations",
  prismaModels: "Organization, OrganizationSubscription, SubscriptionPlan",
  status: "foundation-ready" as const,
};