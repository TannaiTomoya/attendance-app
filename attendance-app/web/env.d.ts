declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    HIBI_ACCESS_CODE: string;
    HIBI_ADMIN_CODE: string;
    LINE_CHANNEL_SECRET: string;
    LINE_CHANNEL_ACCESS_TOKEN: string;
    LINE_FRIEND_URL: string;
    ASSETS: Fetcher;
    IMAGES: {
      input(stream: ReadableStream): {
        transform(options: Record<string, unknown>): {
          output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
        };
      };
    };
  }
}
