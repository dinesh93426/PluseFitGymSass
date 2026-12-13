export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "PulseFit OS — Multi-Tenant Gym SaaS API",
    version: "1.1.0",
    description:
      "Multi-tenant Express + TypeScript + Prisma + Cloud PostgreSQL API with JWT Authentication, Refresh Token Rotation, RBAC, and Organization/Branch Isolation.",
  },
  servers: [{ url: "/api/v1", description: "API v1 Base Path" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Short-lived JWT access token returned by /auth/login or /auth/refresh",
      },
      refreshCookie: {
        type: "apiKey",
        in: "cookie",
        name: "pulsefit_refresh_token",
        description: "HttpOnly SameSite refresh token cookie rotated on /auth/refresh",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: false },
          message: { type: "string", example: "Validation failed" },
          errors: { type: "array", items: { type: "object" } },
        },
      },
      RegisterOrganizationRequest: {
        type: "object",
        required: ["owner", "gym", "branch"],
        properties: {
          owner: {
            type: "object",
            required: ["fullName", "email", "phone", "password", "confirmPassword"],
            properties: {
              fullName: { type: "string", example: "Siddharth Rao" },
              email: { type: "string", format: "email", example: "owner@example.com" },
              phone: { type: "string", example: "+91 98450 00101" },
              password: { type: "string", example: "StrongPass1" },
              confirmPassword: { type: "string", example: "StrongPass1" },
            },
          },
          gym: {
            type: "object",
            required: ["name", "businessEmail", "businessPhone", "address", "city", "state"],
            properties: {
              name: { type: "string", example: "IronPeak Athletics" },
              businessEmail: { type: "string", format: "email" },
              businessPhone: { type: "string" },
              address: { type: "string" },
              city: { type: "string" },
              state: { type: "string" },
              country: { type: "string", default: "India" },
              gstin: { type: "string", nullable: true },
            },
          },
          branch: {
            type: "object",
            required: ["name", "address", "phone"],
            properties: {
              name: { type: "string", example: "Indiranagar Flagship" },
              address: { type: "string" },
              phone: { type: "string" },
            },
          },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email", example: "owner@example.com" },
          password: { type: "string", example: "StrongPass1" },
        },
      },
      CreateInvoiceRequest: {
        type: "object",
        required: ["memberId", "items"],
        properties: {
          memberId: { type: "string", format: "uuid" },
          branchId: { type: "string", format: "uuid" },
          membershipId: { type: "string", format: "uuid", nullable: true },
          dueDate: { type: "string", format: "date-time" },
          placeOfSupplyState: { type: "string", example: "Karnataka" },
          taxMode: { type: "string", enum: ["EXCLUSIVE", "INCLUSIVE"], default: "EXCLUSIVE" },
          discountInr: { type: "number", example: 100 },
          issueImmediately: { type: "boolean", default: false },
          items: {
            type: "array",
            items: {
              type: "object",
              required: ["description", "unitPriceInr"],
              properties: {
                description: { type: "string", example: "Quarterly Pro Transform" },
                hsnSacCode: { type: "string", example: "999723" },
                quantity: { type: "number", example: 1 },
                unitPriceInr: { type: "number", example: 5000 },
                discountInr: { type: "number", example: 0 },
                taxRatePct: { type: "number", example: 18 },
              },
            },
          },
        },
      },
      CreatePaymentRequest: {
        type: "object",
        required: ["memberId", "amountInr", "method"],
        properties: {
          memberId: { type: "string", format: "uuid" },
          branchId: { type: "string", format: "uuid" },
          invoiceId: { type: "string", format: "uuid" },
          amountInr: { type: "number", example: 2500 },
          method: {
            type: "string",
            enum: ["CASH", "UPI", "CARD", "BANK_TRANSFER", "ONLINE", "CHEQUE", "OTHER", "RAZORPAY"],
          },
          status: { type: "string", enum: ["PENDING", "SUCCESS", "FAILED"], default: "SUCCESS" },
          referenceId: { type: "string", example: "UTR-4982104" },
          idempotencyKey: { type: "string", example: "pay-key-123" },
        },
      },
      CreateRefundRequest: {
        type: "object",
        required: ["amountInr", "reason"],
        properties: {
          amountInr: { type: "number", example: 500 },
          reason: { type: "string", example: "Duplicate charge adjustment" },
          referenceId: { type: "string", nullable: true },
          idempotencyKey: { type: "string", nullable: true },
        },
      },
      AttendanceCheckInRequest: {
        type: "object",
        properties: {
          memberId: { type: "string", format: "uuid" },
          memberCode: { type: "string", example: "MEM-1001" },
          branchId: { type: "string", format: "uuid" },
          method: {
            type: "string",
            enum: ["QR_CODE", "MANUAL", "RFID", "BIOMETRIC", "MEMBER_PORTAL", "QR_SCAN", "MANUAL_DESK", "RFID_CARD", "BIOMETRIC_FACE_ID"],
          },
          manualReason: { type: "string", example: "Forgot phone / front desk check-in" },
          overrideUsed: { type: "boolean", default: false },
          notes: { type: "string", nullable: true },
        },
      },
      AttendanceCheckOutRequest: {
        type: "object",
        properties: {
          memberId: { type: "string", format: "uuid" },
          attendanceId: { type: "string", format: "uuid" },
          method: { type: "string", enum: ["QR_CODE", "MANUAL", "RFID", "BIOMETRIC", "MEMBER_PORTAL"] },
          notes: { type: "string", nullable: true },
        },
      },
      QrVerifyRequest: {
        type: "object",
        required: ["qrToken"],
        properties: {
          qrToken: { type: "string", example: "PFQR:9e8b7a..." },
          branchId: { type: "string", format: "uuid" },
          deviceLabel: { type: "string", example: "Main Turnstile #1" },
        },
      },
      CreateLeadRequest: {
        type: "object",
        required: ["branchId", "fullName", "phone"],
        properties: {
          branchId: { type: "string", format: "uuid" },
          fullName: { type: "string", example: "Karan Mehta" },
          phone: { type: "string", example: "+91 9876543210" },
          email: { type: "string", format: "email", nullable: true },
          source: {
            type: "string",
            enum: ["WALK_IN", "WEBSITE", "WHATSAPP", "INSTAGRAM", "FACEBOOK", "GOOGLE", "REFERRAL", "PHONE_CALL", "ADVERTISEMENT", "OTHER"],
          },
          priority: { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "URGENT"] },
          interestedPlanId: { type: "string", format: "uuid", nullable: true },
          assignedStaffUserId: { type: "string", format: "uuid", nullable: true },
          budget: { type: "number", nullable: true },
          fitnessGoal: { type: "string", nullable: true },
          nextFollowUpAt: { type: "string", format: "date-time", nullable: true },
          notes: { type: "string", nullable: true },
        },
      },
      ConvertLeadRequest: {
        type: "object",
        properties: {
          branchId: { type: "string", format: "uuid" },
          membershipPlanId: { type: "string", format: "uuid" },
          startDate: { type: "string", format: "date-time" },
          discountInr: { type: "number", default: 0 },
          paymentStatus: { type: "string", enum: ["PAID", "PARTIALLY_PAID", "PENDING"], default: "PENDING" },
          paymentReference: { type: "string", nullable: true },
          assignedTrainerId: { type: "string", format: "uuid", nullable: true },
        },
      },
      ConnectWhatsAppRequest: {
        type: "object",
        required: ["wabaId", "phoneNumberId", "accessToken"],
        properties: {
          wabaId: { type: "string" },
          phoneNumberId: { type: "string" },
          displayPhoneNumber: { type: "string" },
          verifiedBusinessName: { type: "string" },
          accessToken: { type: "string", writeOnly: true },
          tokenExpiresAt: { type: "string", format: "date-time" },
          verifyWithProvider: { type: "boolean", default: true },
        },
      },
      SendWhatsAppMessageRequest: {
        type: "object",
        properties: {
          memberId: { type: "string", format: "uuid" },
          leadId: { type: "string", format: "uuid" },
          recipientPhone: { type: "string" },
          messageType: { type: "string", enum: ["TEXT", "TEMPLATE", "IMAGE", "DOCUMENT"], default: "TEMPLATE" },
          templateId: { type: "string", format: "uuid" },
          templateName: { type: "string" },
          language: { type: "string", default: "en" },
          templateParameters: { type: "array", items: { type: "string" } },
          textBody: { type: "string" },
          scheduledFor: { type: "string", format: "date-time" },
          idempotencyKey: { type: "string" },
        },
      },
      CreateAutomationRequest: {
        type: "object",
        required: ["name", "triggerEvent"],
        properties: {
          branchId: { type: "string", format: "uuid", nullable: true },
          templateId: { type: "string", format: "uuid", nullable: true },
          name: { type: "string" },
          triggerEvent: {
            type: "string",
            enum: ["MEMBER_CREATED", "MEMBERSHIP_EXPIRING", "MEMBERSHIP_EXPIRED", "PAYMENT_SUCCESS", "PAYMENT_OVERDUE", "LEAD_CREATED", "LEAD_ASSIGNED", "FOLLOWUP_DUE", "TRIAL_BOOKED", "BIRTHDAY", "MEMBER_INACTIVE"],
          },
          targetAudience: { type: "string", enum: ["MEMBERS", "LEADS", "BOTH"] },
          delayMinutes: { type: "integer", default: 0 },
          triggerOffsetDays: { type: "integer", nullable: true },
          activateImmediately: { type: "boolean", default: false },
        },
      },
      CreateStaffRequest: {
        type: "object",
        required: ["branchId", "fullName", "email", "phone", "designation"],
        properties: {
          branchId: { type: "string", format: "uuid" },
          branchIds: { type: "array", items: { type: "string", format: "uuid" } },
          fullName: { type: "string" },
          email: { type: "string", format: "email" },
          phone: { type: "string" },
          designation: { type: "string" },
          department: { type: "string", enum: ["MANAGEMENT", "TRAINING", "RECEPTION", "ACCOUNTING", "SALES", "OPERATIONS", "OTHER"] },
          baseSalaryInr: { type: "number" },
        },
      },
      CreateWorkoutPlanRequest: {
        type: "object",
        required: ["name", "goal"],
        properties: {
          name: { type: "string" },
          goal: { type: "string", example: "MUSCLE_GAIN" },
          level: { type: "string", enum: ["BEGINNER", "INTERMEDIATE", "ADVANCED"] },
          trainerId: { type: "string", format: "uuid", nullable: true },
          daysPerWeek: { type: "integer", default: 4 },
          durationWeeks: { type: "integer", default: 8 },
          days: { type: "array", items: { type: "object" } },
        },
      },
      CreateClassRequest: {
        type: "object",
        required: ["branchId", "trainerId", "title", "category"],
        properties: {
          branchId: { type: "string", format: "uuid" },
          trainerId: { type: "string", format: "uuid" },
          title: { type: "string" },
          category: { type: "string" },
          capacity: { type: "integer", default: 20 },
          waitlistCapacity: { type: "integer", default: 5 },
          durationMin: { type: "integer", default: 45 },
          allowAllActiveMemberships: { type: "boolean", default: true },
        },
      },
      AiChatRequest: {
        type: "object",
        required: ["message"],
        properties: {
          conversationId: { type: "string", format: "uuid" },
          branchId: { type: "string", format: "uuid" },
          message: { type: "string", example: "Which members are at highest risk of churning this month?" },
        },
      },
      TriggerAiJobRequest: {
        type: "object",
        properties: {
          jobType: {
            type: "string",
            enum: ["ALL", "DAILY_SUMMARY", "CHURN_RISK", "RENEWAL_RISK", "REVENUE_FORECAST", "LEAD_PRIORITY", "RECOMMENDATIONS"],
            default: "ALL",
          },
          branchId: { type: "string", format: "uuid" },
        },
      },
    },
  },
  tags: [
    { name: "Health", description: "Server and Cloud PostgreSQL health check" },
    { name: "Auth", description: "Registration, login, JWT rotation, sessions, verification & reset" },
    { name: "Organizations", description: "Tenant gym profile & settings" },
    { name: "Users & RBAC", description: "Organization users, roles, permissions & session revocation" },
    { name: "Branches", description: "Branches & branch-level user access assignments" },
    { name: "Members", description: "Complete member CRUD, search, consolidated profiles, notes & statistics" },
    { name: "Membership Plans", description: "Membership plan management with backend price calculation" },
    { name: "Memberships", description: "Assignment, expiry tracking, idempotent renewal, freeze/resume & branch transfer" },
    { name: "Payments", description: "Idempotent payment records, partial allocations, refunds & stats" },
    { name: "Invoices", description: "Indian GST invoice drafting, immutable issuing, voiding & PDF download" },
    { name: "Billing & Reports", description: "Tax settings, financial dashboard & collection/dues/refund reports" },
    { name: "Attendance", description: "Check-in/check-out validation, hashed QR credentials, history, dashboard & low-attendance intelligence" },
    { name: "CRM Leads", description: "Lead pipeline, assignment history, scoring, CSV import/export, timeline & member conversion" },
    { name: "CRM Follow-Ups & Trials", description: "Lead follow-up scheduling/completion/overdue tracking & trial session scheduling" },
    { name: "CRM Analytics", description: "CRM conversion funnel, lead sources, staff & branch performance dashboard" },
    { name: "WhatsApp Business", description: "Encrypted Meta Cloud API connection, policy-checked messaging, consent & template sync" },
    { name: "WhatsApp Webhooks", description: "Meta webhook verification challenge & HMAC-SHA256 idempotent event processor" },
    { name: "Automations", description: "Trigger rules engine, delayed BullMQ background execution, expiry/lead sweeps & dashboard" },
    { name: "Staff", description: "Staff CRUD, multi-branch access, salary RBAC redaction, activation & dashboard" },
    { name: "Trainers", description: "Trainer profiles, availability slots, conflict-safe member assignments & trainer dashboard" },
    { name: "Fitness & Assessments", description: "Exercise library, versioned workout plans, progress, diet plans, BMI assessments & fitness dashboard" },
    { name: "Classes & Bookings", description: "Group classes, conflict-free session calendar, membership eligibility, waitlist promotion & class attendance" },
    { name: "Analytics", description: "Multi-tenant business analytics aggregations across revenue, retention, leads, trainers & automations" },
    { name: "AI Intelligence", description: "AI Business Assistant chat, heuristic churn/renewal/lead scoring, forecasting, health score & recommendations" },
    { name: "Notifications", description: "Organization-scoped operational notifications and unread badge tracking" },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Verify backend server and Cloud PostgreSQL connectivity",
        responses: {
          "200": { description: "API running & DB connected" },
          "503": { description: "DB not configured or unreachable" },
        },
      },
    },
    "/auth/register-organization": {
      post: {
        tags: ["Auth"],
        summary: "Register new gym organization, initial branch, and GYM_OWNER account",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/RegisterOrganizationRequest" } } },
        },
        responses: {
          "201": { description: "Organization, initial branch, owner user & verification token created" },
          "409": { description: "Email already registered", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "422": { description: "Validation failed" },
        },
      },
    },
    "/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new staff user inside the caller's organization (requires users.create)",
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "User created inside organization" },
          "401": { description: "Authentication required" },
          "403": { description: "Missing permission users.create or role escalation blocked" },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Authenticate with email & password; returns access token & sets HttpOnly refresh cookie",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/LoginRequest" } } },
        },
        responses: {
          "200": { description: "Login successful" },
          "401": { description: "Invalid credentials" },
          "429": { description: "Rate limited or temporary failed-attempt lockout" },
        },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Rotate refresh token cookie and issue new access token (reuse revokes session family)",
        security: [{ refreshCookie: [] }],
        responses: { "200": { description: "Rotated tokens" }, "401": { description: "Invalid/reused/expired refresh token" } },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Revoke current refresh session and clear refresh cookie",
        security: [{ refreshCookie: [] }],
        responses: { "200": { description: "Logged out" } },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Return authenticated user, organization, roles, branchIds, and permissions",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Profile fetched" }, "401": { description: "Unauthorized" } },
      },
    },
    "/auth/sessions": {
      get: {
        tags: ["Auth"],
        summary: "List active refresh sessions for the authenticated user",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Sessions list" } },
      },
    },
    "/auth/change-password": {
      post: {
        tags: ["Auth"],
        summary: "Change password and revoke active refresh sessions",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Password changed" }, "400": { description: "Incorrect current password" } },
      },
    },
    "/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        summary: "Request password reset token (always returns generic 200 message)",
        responses: { "200": { description: "Generic confirmation" } },
      },
    },
    "/auth/reset-password": {
      post: {
        tags: ["Auth"],
        summary: "Reset password with single-use token and invalidate active sessions",
        responses: { "200": { description: "Password reset" }, "400": { description: "Invalid/expired token" } },
      },
    },
    "/auth/verify-email": {
      post: {
        tags: ["Auth"],
        summary: "Verify email address using single-use hashed token",
        responses: { "200": { description: "Email verified" }, "400": { description: "Invalid/expired token" } },
      },
    },
    "/auth/resend-verification": {
      post: {
        tags: ["Auth"],
        summary: "Rate-limited email verification resend (generic response)",
        responses: { "200": { description: "Generic confirmation" } },
      },
    },
    "/organizations/current": {
      get: {
        tags: ["Organizations"],
        summary: "Get authenticated user's organization (requires organizations.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Organization retrieved" }, "403": { description: "Forbidden" } },
      },
      patch: {
        tags: ["Organizations"],
        summary: "Update authenticated user's organization (requires organizations.manage)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Updated" }, "403": { description: "Forbidden" } },
      },
    },
    "/users": {
      get: {
        tags: ["Users & RBAC"],
        summary: "List organization users (requires users.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Users list" }, "403": { description: "Forbidden" } },
      },
      post: {
        tags: ["Users & RBAC"],
        summary: "Create organization user with roles & branch assignments (requires users.create)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "User created" }, "403": { description: "Forbidden / anti-escalation" } },
      },
    },
    "/users/{id}": {
      get: {
        tags: ["Users & RBAC"],
        summary: "Get organization user by ID (requires users.view)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "User details" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["Users & RBAC"],
        summary: "Update user roles, status, or branch assignments (requires users.edit)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "User updated" }, "403": { description: "Forbidden" } },
      },
      delete: {
        tags: ["Users & RBAC"],
        summary: "Soft-delete user and revoke active sessions (requires users.delete)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "User deleted" }, "403": { description: "Forbidden" } },
      },
    },
    "/branches/accessible": {
      get: {
        tags: ["Branches"],
        summary: "List branches accessible to the current authenticated user",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Accessible branches" } },
      },
    },
    "/branches/{branchId}/users": {
      post: {
        tags: ["Branches"],
        summary: "Assign an organization user to a branch (requires branches.manage & users.edit)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "branchId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "201": { description: "User assigned" }, "403": { description: "Forbidden" } },
      },
    },
    "/branches/{branchId}/users/{userId}": {
      delete: {
        tags: ["Branches"],
        summary: "Remove user branch assignment (requires branches.manage & users.edit)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "branchId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "userId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Removed" }, "403": { description: "Forbidden" } },
      },
    },
    "/members": {
      get: {
        tags: ["Members"],
        summary: "List/filter/paginate members scoped to organization and branches (requires members.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated members list" }, "403": { description: "Forbidden" } },
      },
      post: {
        tags: ["Members"],
        summary: "Create member with org duplicate protection and auto-generated memberCode (requires members.create)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Member created" }, "409": { description: "Duplicate member" } },
      },
    },
    "/members/search": {
      get: {
        tags: ["Members"],
        summary: "Multi-criteria search, filter, sort & pagination for members (requires members.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated search results" } },
      },
    },
    "/members/stats": {
      get: {
        tags: ["Members"],
        summary: "Aggregated member statistics by branch & status (requires members.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Member statistics" } },
      },
    },
    "/members/{id}": {
      get: {
        tags: ["Members"],
        summary: "Get member by ID with medicalNotes field-level access control (requires members.view)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Member record" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["Members"],
        summary: "Update member profile, tags, status, or trainer (requires members.edit)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Updated" }, "409": { description: "Duplicate email/phone" } },
      },
      delete: {
        tags: ["Members"],
        summary: "Soft-delete/archive member while preserving financial & attendance history (requires members.delete)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Archived" } },
      },
    },
    "/members/{id}/profile": {
      get: {
        tags: ["Members"],
        summary: "Consolidated member profile with paginated memberships, payments, attendance, notes & activity",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Consolidated profile" } },
      },
    },
    "/members/{id}/notes": {
      get: {
        tags: ["Members"],
        summary: "List member notes (MEDICAL notes restricted by members.view_sensitive)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Notes list" } },
      },
      post: {
        tags: ["Members"],
        summary: "Add internal, follow-up, membership, or medical note (requires members.edit)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "201": { description: "Note created" } },
      },
    },
    "/members/{id}/notes/{noteId}": {
      patch: {
        tags: ["Members"],
        summary: "Update member note (requires members.edit)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "noteId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Note updated" } },
      },
      delete: {
        tags: ["Members"],
        summary: "Soft-delete member note (requires members.edit)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "noteId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Note deleted" } },
      },
    },
    "/members/{memberId}/memberships": {
      get: {
        tags: ["Memberships"],
        summary: "Get membership history for a member (requires memberships.view)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Member membership history" } },
      },
    },
    "/membership-plans": {
      get: {
        tags: ["Membership Plans"],
        summary: "List membership plans for the organization (requires memberships.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated plans" } },
      },
      post: {
        tags: ["Membership Plans"],
        summary: "Create membership plan with backend final price calculation (requires membership_plans.manage)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Plan created" } },
      },
    },
    "/membership-plans/{id}": {
      get: {
        tags: ["Membership Plans"],
        summary: "Get membership plan by ID",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Plan details" } },
      },
      patch: {
        tags: ["Membership Plans"],
        summary: "Update/deactivate membership plan and recalculate pricing (requires membership_plans.manage)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Plan updated" } },
      },
      delete: {
        tags: ["Membership Plans"],
        summary: "Soft-delete unused membership plan; returns 409 if memberships exist",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Deleted" }, "409": { description: "Plan in use — deactivate instead" } },
      },
    },
    "/memberships": {
      get: {
        tags: ["Memberships"],
        summary: "List memberships with filters & pagination (requires memberships.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated memberships" } },
      },
      post: {
        tags: ["Memberships"],
        summary: "Assign membership plan to member inside transaction (requires memberships.create)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Membership assigned" } },
      },
    },
    "/memberships/stats": {
      get: {
        tags: ["Memberships"],
        summary: "Aggregated membership KPIs and plan distribution (requires memberships.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Membership stats" } },
      },
    },
    "/memberships/expiring": {
      get: {
        tags: ["Memberships"],
        summary: "Timezone-aware expiry tracking across expired/today/3d/7d/15d/30d buckets",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Expiring memberships and bucket summary" } },
      },
    },
    "/memberships/{id}": {
      get: {
        tags: ["Memberships"],
        summary: "Get membership details including freeze and transfer history",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Membership details" } },
      },
    },
    "/memberships/{id}/renew": {
      post: {
        tags: ["Memberships"],
        summary: "Transactional idempotent renewal with row lock against duplicate concurrent renewals",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "201": { description: "Renewed" }, "409": { description: "Already renewed" } },
      },
    },
    "/memberships/{id}/freeze": {
      post: {
        tags: ["Memberships"],
        summary: "Freeze active membership and calculate revised expiry date (requires memberships.freeze)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Membership frozen" } },
      },
    },
    "/memberships/{id}/resume": {
      post: {
        tags: ["Memberships"],
        summary: "Resume frozen membership with prorated freeze-day adjustment (requires memberships.freeze)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Membership resumed" } },
      },
    },
    "/memberships/{id}/freeze-history": {
      get: {
        tags: ["Memberships"],
        summary: "Retrieve freeze history for a membership",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Freeze history" } },
      },
    },
    "/memberships/{id}/transfer": {
      post: {
        tags: ["Memberships"],
        summary: "Transfer membership between branches of the same organization (requires memberships.transfer)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Transferred" } },
      },
    },
    "/members/{id}/balance": {
      get: {
        tags: ["Members", "Billing & Reports"],
        summary: "Member invoiced, paid, outstanding & overdue balance derived from allocations",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Member billing summary" }, "403": { description: "Forbidden" } },
      },
    },
    "/payments": {
      get: {
        tags: ["Payments"],
        summary: "List/filter/paginate payments scoped to organization & branches (requires payments.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated payments list" } },
      },
      post: {
        tags: ["Payments"],
        summary: "Record payment with idempotency key, invoice allocations, overpayment protection & gateway PENDING guard (requires payments.create)",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreatePaymentRequest" } } } },
        responses: { "201": { description: "Payment created" }, "400": { description: "Overpayment / validation error" }, "422": { description: "Validation failed" } },
      },
    },
    "/payments/stats": {
      get: {
        tags: ["Payments"],
        summary: "Payment collection, refund & method breakdown stats (requires payments.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Payment stats" } },
      },
    },
    "/payments/{id}": {
      get: {
        tags: ["Payments"],
        summary: "Get payment details including allocations & refunds (requires payments.view)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Payment details" }, "404": { description: "Not found" } },
      },
    },
    "/payments/{id}/refund": {
      post: {
        tags: ["Payments"],
        summary: "Record full or partial refund without altering original payment amount (requires payments.refund)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateRefundRequest" } } } },
        responses: { "201": { description: "Refund recorded" }, "400": { description: "Exceeds refundable balance" } },
      },
    },
    "/invoices": {
      get: {
        tags: ["Invoices"],
        summary: "List/filter invoices (requires invoices.view)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated invoices" } },
      },
      post: {
        tags: ["Invoices"],
        summary: "Create draft or issued invoice with concurrency-safe sequence & integer-paise GST calculation (requires invoices.create)",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateInvoiceRequest" } } } },
        responses: { "201": { description: "Invoice created" }, "422": { description: "Validation failed" } },
      },
    },
    "/invoices/{id}": {
      get: {
        tags: ["Invoices"],
        summary: "Get invoice details & items (requires invoices.view)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Invoice details" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["Invoices"],
        summary: "Update permitted DRAFT invoice fields & recalculate GST (requires invoices.create)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Draft updated" }, "409": { description: "Issued/finalized invoices are immutable" } },
      },
    },
    "/invoices/{id}/issue": {
      post: {
        tags: ["Invoices"],
        summary: "Issue DRAFT invoice and freeze immutable business/member/tax snapshot (requires invoices.issue)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Invoice issued" }, "409": { description: "Already issued" } },
      },
    },
    "/invoices/{id}/void": {
      post: {
        tags: ["Invoices"],
        summary: "Void unpaid invoice with reason (requires invoices.void)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Invoice voided" }, "409": { description: "Cannot void invoice with active payments" } },
      },
    },
    "/invoices/{id}/pdf": {
      get: {
        tags: ["Invoices"],
        summary: "Download GST Tax Invoice PDF rendered from immutable snapshot (requires invoices.view)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "application/pdf binary" } },
      },
    },
    "/billing/tax-settings": {
      get: {
        tags: ["Billing & Reports"],
        summary: "Get organization GST and tax prefix settings",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Tax settings" } },
      },
      patch: {
        tags: ["Billing & Reports"],
        summary: "Configure organization GSTIN, state, tax rate, tax mode & overpayment policy",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Tax settings updated" } },
      },
    },
    "/billing/dashboard": {
      get: {
        tags: ["Billing & Reports"],
        summary: "Financial dashboard KPIs, revenue trends, dues & branch breakdown (requires billing.reports)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Financial dashboard data" } },
      },
    },
    "/billing/reports/daily-collections": {
      get: { tags: ["Billing & Reports"], summary: "Daily collection report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/billing/reports/weekly-collections": {
      get: { tags: ["Billing & Reports"], summary: "Weekly collection report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/billing/reports/monthly-revenue": {
      get: { tags: ["Billing & Reports"], summary: "Monthly revenue report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/billing/reports/outstanding-dues": {
      get: { tags: ["Billing & Reports"], summary: "Outstanding dues report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/billing/reports/overdue-invoices": {
      get: { tags: ["Billing & Reports"], summary: "Overdue invoices report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/billing/reports/refunds": {
      get: { tags: ["Billing & Reports"], summary: "Refunds report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/billing/reports/payment-methods": {
      get: { tags: ["Billing & Reports"], summary: "Payment method breakdown report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/billing/reports/branch-revenue": {
      get: { tags: ["Billing & Reports"], summary: "Branch-wise revenue report", security: [{ bearerAuth: [] }], responses: { "200": { description: "Report" } } },
    },
    "/attendance/check-in": {
      post: {
        tags: ["Attendance"],
        summary: "Validate member/membership/branch policies and record check-in (requires attendance.checkin, plus attendance.manual for MANUAL)",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/AttendanceCheckInRequest" } } } },
        responses: { "201": { description: "Checked in" }, "400": { description: "Expired/frozen/invalid membership" }, "409": { description: "Duplicate active check-in" } },
      },
    },
    "/attendance/check-out": {
      post: {
        tags: ["Attendance"],
        summary: "Close active CHECKED_IN session and compute durationMinutes (requires attendance.checkout)",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/AttendanceCheckOutRequest" } } } },
        responses: { "200": { description: "Checked out" }, "400": { description: "No active check-in session" } },
      },
    },
    "/attendance/qr/generate": {
      post: { tags: ["Attendance"], summary: "Issue PII-free hashed member QR credential (requires attendance.qr.manage)", security: [{ bearerAuth: [] }], responses: { "201": { description: "Generated" }, "409": { description: "Active QR exists" } } },
    },
    "/attendance/qr/verify": {
      post: {
        tags: ["Attendance"],
        summary: "Rate-limited backend QR token hash verification and atomic check-in (requires attendance.checkin)",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/QrVerifyRequest" } } } },
        responses: { "201": { description: "QR check-in verified" }, "401": { description: "Invalid/revoked/expired QR" }, "409": { description: "Already checked in" } },
      },
    },
    "/attendance/qr/regenerate": {
      post: { tags: ["Attendance"], summary: "Revoke active QR credential and issue fresh token (requires attendance.qr.manage)", security: [{ bearerAuth: [] }], responses: { "201": { description: "Regenerated" } } },
    },
    "/attendance/qr/revoke": {
      post: { tags: ["Attendance"], summary: "Revoke active QR credential (requires attendance.qr.manage)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Revoked" } } },
    },
    "/attendance": {
      get: { tags: ["Attendance"], summary: "Paginated, filterable attendance logs (requires attendance.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Attendance records" } } },
    },
    "/attendance/today": {
      get: { tags: ["Attendance"], summary: "Today's check-ins and live occupancy count (requires attendance.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Today's summary" } } },
    },
    "/attendance/stats": {
      get: { tags: ["Attendance"], summary: "Attendance KPI stats (requires attendance.analytics or attendance.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Stats" } } },
    },
    "/attendance/dashboard": {
      get: { tags: ["Attendance"], summary: "Peak hours, daily/weekly/monthly trends, branch attendance, active members & decline alerts (requires attendance.analytics)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Dashboard" } } },
    },
    "/attendance/low-attendance": {
      get: { tags: ["Attendance"], summary: "Low-attendance & declining visit risk detection (LOW/MEDIUM/HIGH)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Flagged members" } } },
    },
    "/attendance/member/{memberId}": {
      get: {
        tags: ["Attendance"],
        summary: "Member visit history, streak, frequency & missed pattern metrics",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Member attendance history" } },
      },
    },
    "/attendance/{id}": {
      get: { tags: ["Attendance"], summary: "Get attendance record with audit trail", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Record" } } },
      patch: { tags: ["Attendance"], summary: "Correct attendance timestamps/branch with audit reason (requires attendance.edit)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/attendance/{id}/cancel": {
      post: { tags: ["Attendance"], summary: "Cancel erroneous attendance session preserving audit log (requires attendance.cancel)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Cancelled" } } },
    },
    "/attendance/settings": {
      get: { tags: ["Attendance"], summary: "Get attendance grace-period & exception policy settings", security: [{ bearerAuth: [] }], responses: { "200": { description: "Settings" } } },
      patch: { tags: ["Attendance"], summary: "Update attendance policy settings (requires attendance.edit or settings.manage)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Updated" } } },
    },
    "/leads": {
      get: { tags: ["CRM Leads"], summary: "List/filter/paginate CRM leads with role-based visibility (requires leads.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Paginated leads" } } },
      post: { tags: ["CRM Leads"], summary: "Create lead with duplicate warning metadata and initial score (requires leads.create)", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateLeadRequest" } } } }, responses: { "201": { description: "Lead created" } } },
    },
    "/leads/search": {
      get: { tags: ["CRM Leads"], summary: "Search leads by name, phone, email, leadNumber, tags, status, source or date range", security: [{ bearerAuth: [] }], responses: { "200": { description: "Search results" } } },
    },
    "/leads/stats": {
      get: { tags: ["CRM Leads"], summary: "Lead pipeline, source, priority & score KPI statistics", security: [{ bearerAuth: [] }], responses: { "200": { description: "Lead stats" } } },
    },
    "/leads/assigned-to-me": {
      get: { tags: ["CRM Leads"], summary: "Leads currently assigned to authenticated staff user", security: [{ bearerAuth: [] }], responses: { "200": { description: "Assigned leads" } } },
    },
    "/leads/unassigned": {
      get: { tags: ["CRM Leads"], summary: "Unassigned leads within accessible branches", security: [{ bearerAuth: [] }], responses: { "200": { description: "Unassigned leads" } } },
    },
    "/leads/assignment-history": {
      get: { tags: ["CRM Leads"], summary: "Paginated lead assignment/reassignment audit log", security: [{ bearerAuth: [] }], responses: { "200": { description: "Assignment history" } } },
    },
    "/leads/import": {
      post: { tags: ["CRM Leads"], summary: "Bounded synchronous CSV/rows lead import (max 500 rows) with error CSV report (requires leads.import)", security: [{ bearerAuth: [] }], responses: { "201": { description: "Import summary" } } },
    },
    "/leads/export": {
      get: { tags: ["CRM Leads"], summary: "Export filtered leads as CSV (requires leads.export)", security: [{ bearerAuth: [] }], responses: { "200": { description: "CSV file download" } } },
    },
    "/leads/{id}": {
      get: { tags: ["CRM Leads"], summary: "Lead details with follow-ups, trials, assignments & score history", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Lead details" } } },
      patch: { tags: ["CRM Leads"], summary: "Update lead details, priority or stage (requires leads.update)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
      delete: { tags: ["CRM Leads"], summary: "Soft-delete lead preserving audit/activity history (requires leads.archive)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Deleted" } } },
    },
    "/leads/{id}/archive": {
      post: { tags: ["CRM Leads"], summary: "Archive lead without deleting conversion or timeline records (requires leads.archive)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Archived" } } },
    },
    "/leads/{id}/assign": {
      post: { tags: ["CRM Leads"], summary: "Assign or reassign lead to verified branch staff with history log (requires leads.assign)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Assigned" } } },
    },
    "/leads/{id}/activities": {
      get: { tags: ["CRM Leads"], summary: "Append-only lead activity timeline", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Activity timeline" } } },
    },
    "/leads/{id}/convert": {
      post: { tags: ["CRM Leads"], summary: "Atomically convert lead to Member (+ optional PENDING_PAYMENT Membership) with advisory duplicate lock (requires leads.convert)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/ConvertLeadRequest" } } } }, responses: { "201": { description: "Lead converted" }, "409": { description: "Already converted or duplicate member" } } },
    },
    "/leads/{id}/follow-ups": {
      post: { tags: ["CRM Follow-Ups & Trials"], summary: "Schedule a follow-up task for a lead (requires followups.create)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Follow-up scheduled" } } },
      get: { tags: ["CRM Follow-Ups & Trials"], summary: "List follow-ups for a lead (requires followups.view)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Follow-ups" } } },
    },
    "/follow-ups/upcoming": {
      get: { tags: ["CRM Follow-Ups & Trials"], summary: "Pending follow-ups scheduled from now forward", security: [{ bearerAuth: [] }], responses: { "200": { description: "Upcoming follow-ups" } } },
    },
    "/follow-ups/overdue": {
      get: { tags: ["CRM Follow-Ups & Trials"], summary: "Pending/overdue follow-ups past scheduledAt", security: [{ bearerAuth: [] }], responses: { "200": { description: "Overdue follow-ups" } } },
    },
    "/follow-ups/today": {
      get: { tags: ["CRM Follow-Ups & Trials"], summary: "Follow-ups scheduled for today in org timezone", security: [{ bearerAuth: [] }], responses: { "200": { description: "Today's follow-ups" } } },
    },
    "/follow-ups/{id}": {
      patch: { tags: ["CRM Follow-Ups & Trials"], summary: "Reschedule or update follow-up (requires followups.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/follow-ups/{id}/complete": {
      post: { tags: ["CRM Follow-Ups & Trials"], summary: "Explicitly complete a follow-up with outcome (requires followups.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Completed" } } },
    },
    "/follow-ups/{id}/cancel": {
      post: { tags: ["CRM Follow-Ups & Trials"], summary: "Cancel a follow-up with reason (requires followups.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Cancelled" } } },
    },
    "/leads/{id}/trials": {
      post: { tags: ["CRM Follow-Ups & Trials"], summary: "Schedule trial session with trainer & lead overlap conflict validation (requires trials.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Trial scheduled" }, "409": { description: "Schedule conflict" } } },
      get: { tags: ["CRM Follow-Ups & Trials"], summary: "List trial sessions for a lead", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Trials" } } },
    },
    "/trials/{id}": {
      patch: { tags: ["CRM Follow-Ups & Trials"], summary: "Reschedule or update trial session with conflict check (requires trials.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/trials/{id}/complete": {
      post: { tags: ["CRM Follow-Ups & Trials"], summary: "Complete trial session and record outcome (requires trials.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Completed" } } },
    },
    "/trials/{id}/cancel": {
      post: { tags: ["CRM Follow-Ups & Trials"], summary: "Cancel trial session with reason (requires trials.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Cancelled" } } },
    },
    "/crm/dashboard": {
      get: { tags: ["CRM Analytics"], summary: "CRM funnel, sources, staff/branch conversion, trials & follow-up KPIs (requires crm.analytics)", security: [{ bearerAuth: [] }], responses: { "200": { description: "CRM dashboard" } } },
    },
    "/whatsapp/connect": {
      post: { tags: ["WhatsApp Business"], summary: "Connect org WhatsApp Business Cloud API account with AES-256-GCM token encryption (requires whatsapp.connect)", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ConnectWhatsAppRequest" } } } }, responses: { "201": { description: "Connected (token never returned)" } } },
    },
    "/whatsapp/connection": {
      get: { tags: ["WhatsApp Business"], summary: "Get masked org WhatsApp Business connection status (requires whatsapp.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Connection metadata" } } },
    },
    "/whatsapp/disconnect": {
      post: { tags: ["WhatsApp Business"], summary: "Disconnect WhatsApp Business account and purge encrypted credential (requires whatsapp.disconnect)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Disconnected" } } },
    },
    "/whatsapp/test-connection": {
      post: { tags: ["WhatsApp Business"], summary: "Verify active Meta Cloud API credentials live (requires whatsapp.connect)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Verified" } } },
    },
    "/whatsapp/phone-numbers": {
      get: { tags: ["WhatsApp Business"], summary: "List Meta WABA registered phone numbers (requires whatsapp.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Phone numbers" } } },
    },
    "/whatsapp/consent": {
      post: { tags: ["WhatsApp Business"], summary: "Record or update recipient WhatsApp transactional/marketing consent & opt-out status (requires whatsapp.send)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Consent updated" } } },
    },
    "/whatsapp/messages/send": {
      post: { tags: ["WhatsApp Business"], summary: "Policy-checked async queue dispatch of approved template or 24h-window message (requires whatsapp.send)", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/SendWhatsAppMessageRequest" } } } }, responses: { "202": { description: "Queued in BullMQ" }, "403": { description: "Opt-out or missing consent" } } },
    },
    "/whatsapp/messages": {
      get: { tags: ["WhatsApp Business"], summary: "List paginated outbound & inbound WhatsApp messages (requires whatsapp.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Messages" } } },
    },
    "/whatsapp/messages/stats": {
      get: { tags: ["WhatsApp Business"], summary: "WhatsApp delivery, read, failed & opt-out stats (requires whatsapp.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Stats" } } },
    },
    "/whatsapp/messages/{id}": {
      get: { tags: ["WhatsApp Business"], summary: "Get WhatsApp message details & delivery timestamps", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Message details" } } },
    },
    "/whatsapp/templates": {
      post: { tags: ["WhatsApp Business"], summary: "Create DRAFT WhatsApp message template or submit to Meta (requires whatsapp.templates.manage)", security: [{ bearerAuth: [] }], responses: { "201": { description: "Template created" } } },
      get: { tags: ["WhatsApp Business"], summary: "List WhatsApp templates & Meta approval statuses (requires whatsapp.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Templates" } } },
    },
    "/whatsapp/templates/sync": {
      post: { tags: ["WhatsApp Business"], summary: "Synchronize official template approval statuses from Meta WABA (requires whatsapp.templates.manage)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Synced" } } },
    },
    "/whatsapp/templates/{id}": {
      get: { tags: ["WhatsApp Business"], summary: "Get template details", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Template" } } },
      patch: { tags: ["WhatsApp Business"], summary: "Update template draft (requires whatsapp.templates.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/webhooks/whatsapp": {
      get: { tags: ["WhatsApp Webhooks"], summary: "Meta WhatsApp webhook verification challenge", responses: { "200": { description: "Challenge echoed" }, "403": { description: "Invalid token" } } },
      post: { tags: ["WhatsApp Webhooks"], summary: "Idempotent Meta webhook receiver with X-Hub-Signature-256 HMAC verification", responses: { "200": { description: "Processed or deduplicated" }, "401": { description: "Invalid signature" } } },
    },
    "/automations/dashboard": {
      get: { tags: ["Automations"], summary: "Automation & messaging KPIs, renewal & lead follow-up performance (requires automations.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Automation dashboard" } } },
    },
    "/automations/run-sweep": {
      post: { tags: ["Automations"], summary: "Trigger renewal, overdue payment, birthday, follow-up or inactive sweeps (requires automations.activate)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Sweep queued" } } },
    },
    "/automations": {
      post: { tags: ["Automations"], summary: "Create trigger automation rule (requires automations.create)", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateAutomationRequest" } } } }, responses: { "201": { description: "Created" } } },
      get: { tags: ["Automations"], summary: "List organization automations (requires automations.view)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Automations" } } },
    },
    "/automations/{id}": {
      get: { tags: ["Automations"], summary: "Get automation details", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Automation" } } },
      patch: { tags: ["Automations"], summary: "Update automation rule (requires automations.update)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
      delete: { tags: ["Automations"], summary: "Soft-delete automation & cancel pending background jobs (requires automations.delete)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Deleted" } } },
    },
    "/automations/{id}/activate": {
      post: { tags: ["Automations"], summary: "Activate automation (requires APPROVED Meta template & automations.activate)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Activated" } } },
    },
    "/automations/{id}/pause": {
      post: { tags: ["Automations"], summary: "Pause automation (requires automations.activate)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Paused" } } },
    },
    "/automations/{id}/logs": {
      get: { tags: ["Automations"], summary: "Paginated automation execution logs (requires automations.logs.view)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Logs" } } },
    },
    "/staff/dashboard": {
      get: { tags: ["Staff"], summary: "Staff & trainer overview, upcoming sessions, availability & branch distribution", security: [{ bearerAuth: [] }], responses: { "200": { description: "Staff dashboard" } } },
    },
    "/staff": {
      post: { tags: ["Staff"], summary: "Create staff record (requires staff.create; salary fields require staff.salary.view)", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateStaffRequest" } } } }, responses: { "201": { description: "Staff created" } } },
      get: { tags: ["Staff"], summary: "List paginated staff members with branch scope & salary redaction", security: [{ bearerAuth: [] }], responses: { "200": { description: "Staff list" } } },
    },
    "/staff/{id}": {
      get: { tags: ["Staff"], summary: "Get staff profile", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Staff details" } } },
      patch: { tags: ["Staff"], summary: "Update staff record (requires staff.update)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/staff/{id}/activate": {
      post: { tags: ["Staff"], summary: "Re-activate staff member", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Activated" } } },
    },
    "/staff/{id}/deactivate": {
      post: { tags: ["Staff"], summary: "Deactivate staff member preserving employment history", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Deactivated" } } },
    },
    "/staff/{id}/activity": {
      get: { tags: ["Staff"], summary: "Staff employment & role audit history", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Activity logs" } } },
    },
    "/trainers/stats": {
      get: { tags: ["Trainers"], summary: "Trainer count, active assignments & upcoming sessions stats", security: [{ bearerAuth: [] }], responses: { "200": { description: "Trainer stats" } } },
    },
    "/trainers": {
      post: { tags: ["Trainers"], summary: "Create trainer profile (requires trainers.manage)", security: [{ bearerAuth: [] }], responses: { "201": { description: "Trainer created" } } },
      get: { tags: ["Trainers"], summary: "List trainers by branch or specialization", security: [{ bearerAuth: [] }], responses: { "200": { description: "Trainers" } } },
    },
    "/trainers/{id}": {
      get: { tags: ["Trainers"], summary: "Get trainer profile", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Trainer" } } },
      patch: { tags: ["Trainers"], summary: "Update trainer profile (requires trainers.manage)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/trainers/{id}/dashboard": {
      get: { tags: ["Trainers"], summary: "Trainer dashboard: assigned members, sessions, plans & recent assessments", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Trainer dashboard" } } },
    },
    "/trainers/{id}/assign-member": {
      post: { tags: ["Trainers"], summary: "Assign member with branch, availability & capacity checks + history log", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Assigned" } } },
    },
    "/trainers/{id}/remove-member": {
      post: { tags: ["Trainers"], summary: "Unassign member from trainer preserving history", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Removed" } } },
    },
    "/trainers/{id}/members": {
      get: { tags: ["Trainers"], summary: "List active members assigned to trainer", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Assigned members" } } },
    },
    "/trainers/{id}/schedule": {
      get: { tags: ["Trainers"], summary: "Combined availability windows, group class sessions & CRM trial schedule", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Trainer schedule" } } },
    },
    "/trainers/{id}/availability": {
      post: { tags: ["Trainers"], summary: "Add trainer availability slot with overlap check", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Slot created" }, "409": { description: "Overlap" } } },
      get: { tags: ["Trainers"], summary: "List trainer availability slots", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Slots" } } },
    },
    "/trainers/{id}/availability/{slotId}": {
      patch: { tags: ["Trainers"], summary: "Update trainer availability slot", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }, { name: "slotId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
      delete: { tags: ["Trainers"], summary: "Delete trainer availability slot", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }, { name: "slotId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Deleted" } } },
    },
    "/workout-plans/exercises": {
      post: { tags: ["Fitness & Assessments"], summary: "Add reusable exercise definition", security: [{ bearerAuth: [] }], responses: { "201": { description: "Created" } } },
      get: { tags: ["Fitness & Assessments"], summary: "Search exercise library", security: [{ bearerAuth: [] }], responses: { "200": { description: "Exercises" } } },
    },
    "/workout-plans": {
      post: { tags: ["Fitness & Assessments"], summary: "Create structured workout plan (days & exercises)", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateWorkoutPlanRequest" } } } }, responses: { "201": { description: "Created" } } },
      get: { tags: ["Fitness & Assessments"], summary: "List workout plans", security: [{ bearerAuth: [] }], responses: { "200": { description: "Workout plans" } } },
    },
    "/workout-plans/{id}": {
      get: { tags: ["Fitness & Assessments"], summary: "Get workout plan details", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Plan" } } },
      patch: { tags: ["Fitness & Assessments"], summary: "Update workout plan (auto-versions snapshot when historical assignments/progress exist)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/workout-plans/{id}/assign": {
      post: { tags: ["Fitness & Assessments"], summary: "Assign workout plan to member preserving previous plan assignments", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Assigned" } } },
    },
    "/workout-plans/{id}/progress": {
      post: { tags: ["Fitness & Assessments"], summary: "Record member exercise completion, sets, reps, weight & feedback", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Progress recorded" } } },
      get: { tags: ["Fitness & Assessments"], summary: "List progress entries for a workout plan", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Progress list" } } },
    },
    "/diet-plans": {
      post: { tags: ["Fitness & Assessments"], summary: "Create structured diet plan with meals & macro calculation", security: [{ bearerAuth: [] }], responses: { "201": { description: "Created" } } },
      get: { tags: ["Fitness & Assessments"], summary: "List diet plans", security: [{ bearerAuth: [] }], responses: { "200": { description: "Diet plans" } } },
    },
    "/diet-plans/{id}": {
      get: { tags: ["Fitness & Assessments"], summary: "Get diet plan details", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Diet plan" } } },
      patch: { tags: ["Fitness & Assessments"], summary: "Update diet plan", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/diet-plans/{id}/assign": {
      post: { tags: ["Fitness & Assessments"], summary: "Assign diet plan to member", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Assigned" } } },
    },
    "/fitness-assessments": {
      post: { tags: ["Fitness & Assessments"], summary: "Record historical fitness assessment with automatic BMI when height & weight supplied", security: [{ bearerAuth: [] }], responses: { "201": { description: "Assessment recorded" } } },
      get: { tags: ["Fitness & Assessments"], summary: "List fitness assessments with sensitive field redaction", security: [{ bearerAuth: [] }], responses: { "200": { description: "Assessments" } } },
    },
    "/fitness-assessments/{id}": {
      get: { tags: ["Fitness & Assessments"], summary: "Get fitness assessment", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Assessment" } } },
      patch: { tags: ["Fitness & Assessments"], summary: "Update notes/schedule on assessment preserving measurements", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/fitness/dashboard": {
      get: { tags: ["Fitness & Assessments"], summary: "Fitness KPI dashboard", security: [{ bearerAuth: [] }], responses: { "200": { description: "Dashboard" } } },
    },
    "/members/{memberId}/workout-plans": {
      get: { tags: ["Fitness & Assessments"], summary: "Member assigned workout plans history", security: [{ bearerAuth: [] }], parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Member workout plans" } } },
    },
    "/members/{memberId}/workout-progress": {
      get: { tags: ["Fitness & Assessments"], summary: "Member workout completion history", security: [{ bearerAuth: [] }], parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Workout progress" } } },
    },
    "/members/{memberId}/diet-plans": {
      get: { tags: ["Fitness & Assessments"], summary: "Member assigned diet plans history", security: [{ bearerAuth: [] }], parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Member diet plans" } } },
    },
    "/members/{memberId}/fitness-history": {
      get: { tags: ["Fitness & Assessments"], summary: "Member historical fitness assessments", security: [{ bearerAuth: [] }], parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Assessment history" } } },
    },
    "/members/{memberId}/class-bookings": {
      get: { tags: ["Classes & Bookings"], summary: "Member class booking & attendance history", security: [{ bearerAuth: [] }], parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Member class bookings" } } },
    },
    "/classes": {
      post: { tags: ["Classes & Bookings"], summary: "Create group class (requires classes.manage or classes.create)", security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateClassRequest" } } } }, responses: { "201": { description: "Created" } } },
      get: { tags: ["Classes & Bookings"], summary: "List group classes", security: [{ bearerAuth: [] }], responses: { "200": { description: "Classes" } } },
    },
    "/classes/{id}": {
      get: { tags: ["Classes & Bookings"], summary: "Get group class details", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Class" } } },
      patch: { tags: ["Classes & Bookings"], summary: "Update group class", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/classes/{id}/activate": {
      post: { tags: ["Classes & Bookings"], summary: "Activate group class", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Activated" } } },
    },
    "/classes/{id}/deactivate": {
      post: { tags: ["Classes & Bookings"], summary: "Deactivate group class", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Deactivated" } } },
    },
    "/classes/{id}/sessions": {
      post: { tags: ["Classes & Bookings"], summary: "Schedule class session preventing trainer & duplicate conflicts", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Session scheduled" }, "409": { description: "Conflict" } } },
      get: { tags: ["Classes & Bookings"], summary: "List sessions for a class", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Sessions" } } },
    },
    "/class-sessions/calendar": {
      get: { tags: ["Classes & Bookings"], summary: "Branch & trainer schedule calendar", security: [{ bearerAuth: [] }], responses: { "200": { description: "Calendar sessions" } } },
    },
    "/class-sessions/{id}": {
      get: { tags: ["Classes & Bookings"], summary: "Get session details with confirmed & waitlist counts", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Session" } } },
      patch: { tags: ["Classes & Bookings"], summary: "Update class session preventing conflicts & below-booked capacity", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Updated" } } },
    },
    "/class-sessions/{id}/cancel": {
      post: { tags: ["Classes & Bookings"], summary: "Cancel session & associated bookings", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Cancelled" } } },
    },
    "/class-sessions/{id}/book": {
      post: { tags: ["Classes & Bookings"], summary: "Transactional class booking: checks active membership, eligibility, capacity vs waitlist", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "201": { description: "Confirmed or Waitlisted" }, "403": { description: "Membership ineligible" }, "409": { description: "Duplicate or full" } } },
    },
    "/class-bookings": {
      get: { tags: ["Classes & Bookings"], summary: "List paginated class bookings", security: [{ bearerAuth: [] }], responses: { "200": { description: "Bookings" } } },
    },
    "/class-bookings/{id}/cancel": {
      post: { tags: ["Classes & Bookings"], summary: "Cancel booking & promote next waitlisted member atomically", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Cancelled & waitlist promoted" } } },
    },
    "/class-bookings/{id}/check-in": {
      post: { tags: ["Classes & Bookings"], summary: "Record class attendance check-in (separate from gym turnstile attendance)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Checked in" } } },
    },
    "/class-bookings/{id}/mark-absent": {
      post: { tags: ["Classes & Bookings"], summary: "Mark member absent/no-show for class session", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Marked absent" } } },
    },
    "/analytics/overview": {
      get: { tags: ["Analytics"], summary: "Consolidated organization/branch analytics overview", security: [{ bearerAuth: [] }], responses: { "200": { description: "Overview" } } },
    },
    "/analytics/revenue": {
      get: { tags: ["Analytics"], summary: "Monthly & daily revenue, collection and growth analytics", security: [{ bearerAuth: [] }], responses: { "200": { description: "Revenue analytics" } } },
    },
    "/analytics/memberships": {
      get: { tags: ["Analytics"], summary: "Membership status distribution, expiries and popular plans", security: [{ bearerAuth: [] }], responses: { "200": { description: "Membership analytics" } } },
    },
    "/analytics/attendance": {
      get: { tags: ["Analytics"], summary: "Attendance trends, peak hours & low-attendance count", security: [{ bearerAuth: [] }], responses: { "200": { description: "Attendance analytics" } } },
    },
    "/analytics/retention": {
      get: { tags: ["Analytics"], summary: "Retention, renewal and lapsed member breakdown", security: [{ bearerAuth: [] }], responses: { "200": { description: "Retention analytics" } } },
    },
    "/analytics/leads": {
      get: { tags: ["Analytics"], summary: "CRM lead funnel and conversion analytics", security: [{ bearerAuth: [] }], responses: { "200": { description: "Lead analytics" } } },
    },
    "/analytics/branches": {
      get: { tags: ["Analytics"], summary: "Branch-by-branch revenue, active members and check-in comparison", security: [{ bearerAuth: [] }], responses: { "200": { description: "Branch analytics" } } },
    },
    "/analytics/trainers": {
      get: { tags: ["Analytics"], summary: "Trainer workload, active clients and class engagement", security: [{ bearerAuth: [] }], responses: { "200": { description: "Trainer analytics" } } },
    },
    "/analytics/payments": {
      get: { tags: ["Analytics"], summary: "Payment method mix, overdue balances and refunds", security: [{ bearerAuth: [] }], responses: { "200": { description: "Payment analytics" } } },
    },
    "/analytics/automations": {
      get: { tags: ["Analytics"], summary: "WhatsApp automation rules and delivery statistics", security: [{ bearerAuth: [] }], responses: { "200": { description: "Automation analytics" } } },
    },
    "/ai/chat": {
      post: {
        tags: ["AI Intelligence"],
        summary: "Chat with the AI Business Assistant using authorized org metrics (503 if unconfigured)",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/AiChatRequest" } } } },
        responses: { "200": { description: "Assistant reply" }, "429": { description: "Token/rate limit reached" }, "503": { description: "AI provider not configured" } },
      },
    },
    "/ai/chat/history": {
      get: { tags: ["AI Intelligence"], summary: "List user's AI conversations in the organization", security: [{ bearerAuth: [] }], responses: { "200": { description: "Conversations" } } },
    },
    "/ai/chat/{conversationId}": {
      get: { tags: ["AI Intelligence"], summary: "Retrieve single AI conversation and messages", security: [{ bearerAuth: [] }], parameters: [{ name: "conversationId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Conversation" }, "404": { description: "Not found" } } },
      delete: { tags: ["AI Intelligence"], summary: "Soft-delete AI conversation", security: [{ bearerAuth: [] }], parameters: [{ name: "conversationId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Deleted" } } },
    },
    "/ai/churn-risk": {
      get: { tags: ["AI Intelligence"], summary: "Paginated heuristic member churn-risk scores with transparent factors", security: [{ bearerAuth: [] }], responses: { "200": { description: "Churn list" } } },
    },
    "/ai/churn-risk/summary": {
      get: { tags: ["AI Intelligence"], summary: "Organization churn-risk tier counts and estimated revenue exposure", security: [{ bearerAuth: [] }], responses: { "200": { description: "Summary" } } },
    },
    "/ai/churn-risk/{memberId}": {
      get: { tags: ["AI Intelligence"], summary: "Detailed churn-risk breakdown for a single member", security: [{ bearerAuth: [] }], parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Member churn analysis" } } },
    },
    "/ai/renewal-insights": {
      get: { tags: ["AI Intelligence"], summary: "Advisory membership renewal likelihood list (does not modify memberships)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Renewal insights" } } },
    },
    "/ai/renewal-insights/{memberId}": {
      get: { tags: ["AI Intelligence"], summary: "Advisory renewal insight for a single member", security: [{ bearerAuth: [] }], parameters: [{ name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Member renewal insight" } } },
    },
    "/ai/revenue-forecast": {
      get: { tags: ["AI Intelligence"], summary: "Statistical revenue forecast with uncertainty range & limitations disclosure", security: [{ bearerAuth: [] }], responses: { "200": { description: "Revenue forecast" } } },
    },
    "/ai/revenue-forecast/monthly": {
      get: { tags: ["AI Intelligence"], summary: "Monthly historical + projected revenue trajectory", security: [{ bearerAuth: [] }], responses: { "200": { description: "Monthly trajectory" } } },
    },
    "/ai/revenue-forecast/branch-comparison": {
      get: { tags: ["AI Intelligence"], summary: "Branch-by-branch revenue forecast comparison", security: [{ bearerAuth: [] }], responses: { "200": { description: "Branch comparison" } } },
    },
    "/ai/lead-insights": {
      get: { tags: ["AI Intelligence"], summary: "Lead conversion priority list excluding sensitive attributes", security: [{ bearerAuth: [] }], responses: { "200": { description: "Lead insights" } } },
    },
    "/ai/lead-conversion-summary": {
      get: { tags: ["AI Intelligence"], summary: "Pipeline conversion summary & top lead sources", security: [{ bearerAuth: [] }], responses: { "200": { description: "Summary" } } },
    },
    "/ai/lead-insights/{leadId}": {
      get: { tags: ["AI Intelligence"], summary: "Detailed conversion scoring breakdown for a single lead", security: [{ bearerAuth: [] }], parameters: [{ name: "leadId", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Lead insight" } } },
    },
    "/ai/attendance-insights": {
      get: { tags: ["AI Intelligence"], summary: "Attendance trend intelligence overview", security: [{ bearerAuth: [] }], responses: { "200": { description: "Attendance insights" } } },
    },
    "/ai/attendance-insights/inactive-members": {
      get: { tags: ["AI Intelligence"], summary: "Members with extended attendance drop-offs", security: [{ bearerAuth: [] }], responses: { "200": { description: "Inactive members" } } },
    },
    "/ai/attendance-insights/peak-hours": {
      get: { tags: ["AI Intelligence"], summary: "Peak & off-peak attendance hour analysis", security: [{ bearerAuth: [] }], responses: { "200": { description: "Peak hours" } } },
    },
    "/ai/business-health": {
      get: { tags: ["AI Intelligence"], summary: "Weighted 0-100 Gym Business Health Score across 6 operational pillars", security: [{ bearerAuth: [] }], responses: { "200": { description: "Health score" } } },
    },
    "/ai/daily-summary": {
      get: { tags: ["AI Intelligence"], summary: "Timezone-aware daily owner digest (does not send WhatsApp messages directly)", security: [{ bearerAuth: [] }], responses: { "200": { description: "Daily digest" } } },
    },
    "/ai/recommendations": {
      get: { tags: ["AI Intelligence"], summary: "List deduplicated actionable AI recommendations", security: [{ bearerAuth: [] }], responses: { "200": { description: "Recommendations" } } },
    },
    "/ai/recommendations/{id}": {
      get: { tags: ["AI Intelligence"], summary: "Retrieve single recommendation", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Recommendation" } } },
    },
    "/ai/recommendations/{id}/complete": {
      post: { tags: ["AI Intelligence"], summary: "Mark recommendation completed (audited)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Completed" } } },
    },
    "/ai/recommendations/{id}/dismiss": {
      post: { tags: ["AI Intelligence"], summary: "Dismiss recommendation (audited)", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Dismissed" } } },
    },
    "/ai/jobs/trigger": {
      post: {
        tags: ["AI Intelligence"],
        summary: "Dispatch scheduled AI churn/forecast/daily summary job to BullMQ",
        security: [{ bearerAuth: [] }],
        requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/TriggerAiJobRequest" } } } },
        responses: { "202": { description: "Job queued or executed inline" } },
      },
    },
    "/health/workers": {
      get: { tags: ["Health"], summary: "Redis and background job queue counts for the organization", security: [{ bearerAuth: [] }], responses: { "200": { description: "Worker summary" } } },
    },
    "/notifications": {
      get: { tags: ["Notifications"], summary: "List paginated organization notifications with unread count", security: [{ bearerAuth: [] }], responses: { "200": { description: "Notifications" } } },
    },
    "/notifications/unread-count": {
      get: { tags: ["Notifications"], summary: "Get unread notification count", security: [{ bearerAuth: [] }], responses: { "200": { description: "Unread count" } } },
    },
    "/notifications/{id}/read": {
      post: { tags: ["Notifications"], summary: "Mark a notification as read", security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Marked read" } } },
    },
    "/notifications/read-all": {
      post: { tags: ["Notifications"], summary: "Mark all unread organization notifications as read", security: [{ bearerAuth: [] }], responses: { "200": { description: "Marked all read" } } },
    },
  },
};
