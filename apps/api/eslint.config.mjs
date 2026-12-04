import baseConfig from '@fitledger/config/eslint/base.mjs';

export default [
  ...baseConfig,
  {
    rules: {
      // NestJS emitDecoratorMetadata requires runtime value imports for DI constructor tokens
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
];
