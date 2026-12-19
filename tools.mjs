const name = "prepare_pickup_notice";
const description = "Prepare a pickup notice when the customer asks for a text or an email about their ready order. Choose only the requested channel. This tool never sends a message.";
const parameters = {
  type: "object",
  properties: { channel: { type: "string", enum: ["sms", "email"] } },
  required: ["channel"],
  additionalProperties: false,
};

export const openaiTool = { type: "function", name, description, parameters, strict: true };
export const claudeTool = { name, description, input_schema: parameters };

function decode(call) {
  if (call?.name !== name) throw new Error("Unknown tool");
  const openai = call.type === "function_call";
  if (!openai && call.type !== "tool_use") throw new Error("Unknown tool format");
  const id = openai ? call.call_id : call.id;
  if (typeof id !== "string" || !id.trim()) throw new Error("Missing call ID");
  const input = openai ? parseArguments(call.arguments) : call.input;
  if (!input || typeof input !== "object" || !Object.hasOwn(input, "channel")
      || Object.keys(input).length !== 1 || !["sms", "email"].includes(input.channel)) {
    throw new Error("Expected exactly one channel");
  }
  return { openai, id, channel: input.channel };
}

function parseArguments(value) {
  try {
    if (typeof value === "string") return JSON.parse(value);
  } catch {
    // Keep raw model output out of application errors.
  }
  throw new Error("Expected JSON arguments");
}

// Order state, consent and contact details come from the authenticated application.
function messageFor(channel, order) {
  if (order?.ready !== true || order.approvedChannel !== channel) {
    throw new Error("Pickup notice not authorized");
  }
  const receiver = channel === "sms" ? order.phone : order.email;
  const expected = channel === "sms" ? /^\+[1-9]\d{7,14}$/ : /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (typeof receiver !== "string" || !expected.test(receiver)) throw new Error("Invalid contact");
  const subject = "Your order is ready for pickup";
  const body = "Your order is ready. Bring your confirmation email to the pickup counter.";
  if (channel === "sms") return { channel, receiver, body };
  return { channel, receiver, subject, body };
}

export function preview(call, order) {
  const { openai, id, channel } = decode(call);
  const message = messageFor(channel, order);
  const status = JSON.stringify({ channel, status: "preview_only", sent: false });
  const result = openai
    ? { type: "function_call_output", call_id: id, output: status }
    : { type: "tool_result", tool_use_id: id, content: status };
  return { message, result };
}
