import { createClient } from '@supabase/supabase-js';
import { v2 as cloudinary } from 'cloudinary';

/**
 * Cloud Object Storage Adapter — ZERO local disk usage!
 * Supports:
 *  - Supabase Storage (recommended free tier: 1 GB storage, 5 GB egress)
 *  - Cloudinary (alternative free tier: 25 credits/month)
 *  - Memory (pure RAM Map, ONLY for automated tests & local preview; BLOCKED in production)
 */

function createSupabaseStorage({ url, serviceRoleKey, bucket }) {
  if (!url || !serviceRoleKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_PROVIDER=supabase.');
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let bucketChecked = false;
  async function ensureBucket() {
    if (bucketChecked) return;
    const { data: buckets, error } = await supabase.storage.listBuckets();
    if (!error && buckets && !buckets.some((b) => b.name === bucket)) {
      const { error: createErr } = await supabase.storage.createBucket(bucket, {
        public: false, // STRICT tenant isolation: bucket MUST stay private!
      });
      if (createErr && !createErr.message?.toLowerCase().includes('already exists')) {
        throw new Error(`Could not create Supabase bucket "${bucket}": ${createErr.message}`);
      }
    }
    bucketChecked = true;
  }

  return {
    provider: 'supabase',
    async upload({ objectKey, buffer, mimeType }) {
      await ensureBucket();
      const { error } = await supabase.storage.from(bucket).upload(objectKey, buffer, {
        contentType: mimeType,
        upsert: true,
      });
      if (error) {
        throw new Error(`Supabase Storage upload failed: ${error.message}`);
      }
      return { objectKey, provider: 'supabase' };
    },

    async download({ objectKey }) {
      await ensureBucket();
      const { data, error } = await supabase.storage.from(bucket).download(objectKey);
      if (error || !data) {
        throw new Error(`Supabase Storage download failed: ${error?.message || 'Object not found'}`);
      }
      const arrayBuf = await data.arrayBuffer();
      return Buffer.from(arrayBuf);
    },

    async remove({ objectKey }) {
      await ensureBucket();
      const { error } = await supabase.storage.from(bucket).remove([objectKey]);
      if (error) {
        throw new Error(`Supabase Storage delete failed: ${error.message}`);
      }
    },
  };
}

function createCloudinaryStorage({ cloudName, apiKey, apiSecret, folder }) {
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required when STORAGE_PROVIDER=cloudinary.'
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  function buildPublicId(objectKey) {
    return `${folder}/${objectKey}`.replace(/\/+/g, '/');
  }

  return {
    provider: 'cloudinary',
    async upload({ objectKey, buffer }) {
      const publicId = buildPublicId(objectKey);
      await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            resource_type: 'raw',
            type: 'authenticated', // Never expose raw public URLs directly
            public_id: publicId,
            overwrite: true,
          },
          (err, result) => {
            if (err) reject(new Error(`Cloudinary upload failed: ${err.message}`));
            else resolve(result);
          }
        );
        stream.end(buffer);
      });
      return { objectKey, provider: 'cloudinary' };
    },

    async download({ objectKey }) {
      const publicId = buildPublicId(objectKey);
      const signedUrl = cloudinary.utils.private_download_url(publicId, '', {
        resource_type: 'raw',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) + 120,
      });
      const res = await fetch(signedUrl);
      if (!res.ok) {
        throw new Error(`Cloudinary download failed (HTTP ${res.status})`);
      }
      const arrayBuf = await res.arrayBuffer();
      return Buffer.from(arrayBuf);
    },

    async remove({ objectKey }) {
      const publicId = buildPublicId(objectKey);
      await cloudinary.uploader.destroy(publicId, {
        resource_type: 'raw',
        type: 'authenticated',
        invalidate: true,
      });
    },
  };
}

function createMemoryStorage() {
  const blobs = new Map();

  return {
    provider: 'memory',
    async upload({ objectKey, buffer, mimeType }) {
      blobs.set(objectKey, { buffer: Buffer.from(buffer), mimeType });
      return { objectKey, provider: 'memory' };
    },

    async download({ objectKey }) {
      const item = blobs.get(objectKey);
      if (!item) {
        throw new Error(`Object not found in memory storage: ${objectKey}`);
      }
      return Buffer.from(item.buffer);
    },

    async remove({ objectKey }) {
      blobs.delete(objectKey);
    },

    // Helper for automated tests to assert unreferenced blobs are truly deleted
    _has(objectKey) {
      return blobs.has(objectKey);
    },
    _count() {
      return blobs.size;
    },
  };
}

export function createObjectStorage(env) {
  switch (env.storageProvider) {
    case 'supabase':
      return createSupabaseStorage({
        url: env.supabaseUrl,
        serviceRoleKey: env.supabaseServiceRoleKey,
        bucket: env.supabaseBucket,
      });
    case 'cloudinary':
      return createCloudinaryStorage({
        cloudName: env.cloudinaryCloudName,
        apiKey: env.cloudinaryApiKey,
        apiSecret: env.cloudinaryApiSecret,
        folder: env.cloudinaryFolder,
      });
    case 'memory':
      if (env.isProd) {
        throw new Error('In-memory storage is strictly forbidden in production.');
      }
      return createMemoryStorage();
    default:
      throw new Error(
        `Unsupported STORAGE_PROVIDER "${env.storageProvider}". Use "supabase" or "cloudinary".`
      );
  }
}
