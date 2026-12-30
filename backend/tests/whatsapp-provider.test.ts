import assert from "node:assert/strict";
import test from "node:test";
import { MetaCloudWhatsAppProvider } from "../src/modules/whatsapp/whatsapp.provider";

test("Meta Embedded Signup subscribes the WABA before registering its phone number", async () => {
  const provider = new MetaCloudWhatsAppProvider();
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(input), init });
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    await provider.completeEmbeddedSignup({
      wabaId: "waba_test_12345",
      phoneNumberId: "phone_test_67890",
      accessToken: "test_access_token",
      registrationPin: "123456",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requests.length, 2);
  assert.match(requests[0]?.url ?? "", /\/waba_test_12345\/subscribed_apps$/);
  assert.match(requests[1]?.url ?? "", /\/phone_test_67890\/register$/);
  assert.equal(requests[0]?.init?.method, "POST");
  assert.equal(requests[1]?.init?.method, "POST");
  assert.equal(
    (requests[1]?.init?.headers as Record<string, string>).Authorization,
    "Bearer test_access_token"
  );
  assert.deepEqual(JSON.parse(String(requests[1]?.init?.body)), {
    messaging_product: "whatsapp",
    pin: "123456",
  });
});

test("Meta Embedded Signup does not register a phone when WABA webhook subscription fails", async () => {
  const provider = new MetaCloudWhatsAppProvider();
  let requestCount = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    requestCount += 1;
    return new Response(JSON.stringify({ error: { message: "subscription failed", code: 100 } }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        provider.completeEmbeddedSignup({
          wabaId: "waba_test_12345",
          phoneNumberId: "phone_test_67890",
          accessToken: "test_access_token",
          registrationPin: "123456",
        }),
      /subscription failed/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requestCount, 1);
});

test("MetaCloudWhatsAppProvider sends IMAGE header components using meta-media ID or URL", async () => {
  const provider = new MetaCloudWhatsAppProvider();
  const capturedBodies: Array<Record<string, unknown>> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    capturedBodies.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(
      JSON.stringify({ messages: [{ id: "wamid.offer_test_1", message_status: "accepted" }] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    await provider.sendMessage({
      phoneNumberId: "phone_test_67890",
      accessToken: "test_access_token",
      toPhone: "+919876543210",
      messageType: "TEMPLATE",
      templateName: "gym_special_offer_promo",
      languageCode: "en",
      templateHeaderType: "IMAGE",
      mediaUrl: "meta-media:9988776655",
      templateParameters: ["Aarav", "VYQORA Gym", "20% Off Annual Plan", "31 Dec 2026"],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(capturedBodies.length, 1);
  assert.deepEqual((capturedBodies[0]?.template as Record<string, unknown>)?.components, [
    {
      type: "header",
      parameters: [{ type: "image", image: { id: "9988776655" } }],
    },
    {
      type: "body",
      parameters: [
        { type: "text", text: "Aarav" },
        { type: "text", text: "VYQORA Gym" },
        { type: "text", text: "20% Off Annual Plan" },
        { type: "text", text: "31 Dec 2026" },
      ],
    },
  ]);
});
