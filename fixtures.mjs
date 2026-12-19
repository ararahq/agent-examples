// Fictional orders and simulated tool calls. Neither provider was contacted.
export const smsOrder = {
  eventId: "demo-pickup-42",
  ready: true,
  approvedChannel: "sms",
  phone: "+12025550167",
};

export const emailOrder = {
  eventId: "demo-pickup-73",
  ready: true,
  approvedChannel: "email",
  email: "alex@example.com",
};

// One item from the OpenAI Responses output array.
export const openaiCall = {
  type: "function_call",
  call_id: "call_example_sms",
  name: "prepare_pickup_notice",
  arguments: '{"channel":"sms"}',
};

// One block from the Claude Messages content array.
export const claudeCall = {
  type: "tool_use",
  id: "toolu_example_email",
  name: "prepare_pickup_notice",
  input: { channel: "email" },
};
