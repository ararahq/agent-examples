import { preview } from "./tools.mjs";
import { openaiCall, claudeCall, smsOrder, emailOrder } from "./fixtures.mjs";

for (const [call, order] of [[openaiCall, smsOrder], [claudeCall, emailOrder]]) {
  const { message, result } = preview(call, order);
  console.log("Offline preview · simulated tool call · POST /v1/messages");
  console.log(JSON.stringify(message, null, 2));
  console.log("Return only this block to the model");
  console.log(JSON.stringify(result, null, 2));
}
