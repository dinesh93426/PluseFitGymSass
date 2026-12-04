# Infrastructure & Deployment Manifests

## Environments
- **Local**: `infra/docker/docker-compose.yml` (PostgreSQL 16, Redis 7, MinIO S3, Mailpit).
- **Staging / Production**: Separate AWS accounts or isolated Railway/Render projects with dedicated managed PostgreSQL 16 (PITR enabled), managed Redis, Cloudflare R2 / AWS S3, and KMS/Secrets Manager.

## Deployment Topology (Recommended)
1. **API & BullMQ Workers (`apps/api`)**: Containerized NestJS service + separate worker process replica set behind ALB/Cloudflare.
2. **Next.js Apps (`apps/web`, `apps/member-web`, `apps/admin`)**: Node/Docker or Vercel deployments with edge caching disabled for authenticated tenant routes.
3. **Marketing (`apps/marketing`)**: Static SSG export (`next build` -> `/out`) served from Cloudflare Pages / S3 + CloudFront.
4. **Database Migrations**: Expand/contract pattern executed via `pnpm db:migrate:deploy` in CI/CD pre-deploy hook before rolling app instances.

## IaC Notes
- Terraform / Pulumi modules for AWS (ECS Fargate, RDS Postgres 16 Multi-AZ, ElastiCache Redis, S3, CloudFront, SES) will be placed under `infra/terraform/` in M13 hardening.
- Daily automated snapshots + WAL archiving (PITR) with quarterly restore drills documented in `/docs/RUNBOOKS/data-restore.md`.

