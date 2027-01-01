import { AwsClient } from 'aws4fetch';
import type { Deps } from './app.ts';

const UPLOAD_SECONDS = 300;
const DOWNLOAD_SECONDS = 120;

type R2Settings = { accountId: string; bucketName: string; accessKeyId: string; secret: string };

export function createSigner({ accountId, bucketName, accessKeyId, secret }: R2Settings) {
  // Made when first needed, so a missing key is answered as an ordinary error instead of a crash.
  let client: AwsClient | undefined;
  async function sign(
    method: 'PUT' | 'GET',
    key: string,
    seconds: number,
    headers: Record<string, string>,
    query: Record<string, string> = {},
  ) {
    const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${key}`);
    url.searchParams.set('X-Amz-Expires', String(seconds));
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    client ??= new AwsClient({
      accessKeyId,
      secretAccessKey: secret,
      service: 's3',
      region: 'auto',
    });
    const signed = await client.sign(url.toString(), {
      method,
      headers,
      // Every header becomes part of the signature, so none can be changed or left out.
      aws: { signQuery: true, allHeaders: true },
    });
    return { url: signed.url, expiresAt: new Date(Date.now() + seconds * 1000).toISOString() };
  }
  return {
    async signUpload(key: string, type: string, size: number) {
      // "if-none-match: *" lets the link create the file but never replace it, so a file
      // cannot be swapped after it was checked.
      const headers = { 'content-type': type, 'if-none-match': '*' };
      const signed = await sign('PUT', key, UPLOAD_SECONDS, {
        ...headers,
        'content-length': String(size),
      });
      // The browser sets content-length by itself and forbids setting it by hand.
      return { ...signed, headers };
    },
    signDownload: (key: string, fileName: string, inline: boolean) =>
      sign(
        'GET',
        key,
        DOWNLOAD_SECONDS,
        {},
        {
          'response-content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${fileName}"`,
          'response-content-type': 'application/pdf',
        },
      ),
  };
}

export function createStorage(bucket: R2Bucket, settings: R2Settings): Deps['storage'] {
  return {
    ...createSigner(settings),
    async head(key) {
      const file = await bucket.head(key);
      return file
        ? { size: file.size, type: file.httpMetadata?.contentType, etag: file.etag }
        : null;
    },
    async readStart(key, length) {
      const file = await bucket.get(key, { range: { offset: 0, length } });
      return file ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();
    },
    remove: (keys) => bucket.delete(keys),
  };
}
