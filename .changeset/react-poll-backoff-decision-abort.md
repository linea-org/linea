---
"@linealabs/protocol": patch
"@linealabs/sdk": patch
"@linealabs/sdk-react": patch
---

`useExecution` backs off when it has to poll: every 2 seconds, then 4, 8 and 16 while the Execution reads the same, and every 2 seconds again after a change. A paused Execution is still followed.

`useDecision` aborts its calls in flight when the component unmounts. They reject with an `AbortError` and no state is set afterwards. A decision the API already received stands.
