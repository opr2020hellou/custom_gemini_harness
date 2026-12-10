export async function withRetry(fn, retries = 3, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err?.status || err?.code;
      const isRetryable = status === 503 || status === 429 || String(err.message).includes('503');

      if (!isRetryable || attempt === retries) {
        throw err;
      }

      console.log(`⚠️ API занято (${status}), повтор ${attempt}/${retries} через ${delayMs / 1000}с...`);
      await new Promise((res) => setTimeout(res, delayMs));
      delayMs *= 2;
    }
  }
}