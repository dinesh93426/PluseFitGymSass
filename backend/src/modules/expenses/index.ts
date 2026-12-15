export const expensesModuleMeta = {
  name: "expenses",
  basePath: "/api/v1/expenses",
  prismaModels: "Expense",
  status: "implemented" as const,
};

export { default } from "./expenses.routes";