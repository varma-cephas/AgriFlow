using Amazon.S3;
using Amazon.S3.Model;

namespace backend.Services.Storage
{
    // Production: a private S3 bucket. Credentials come from the EC2 instance role.
    public class S3FileStorage(IAmazonS3 s3, string bucket) : IFileStorage
    {
        public async Task SaveAsync(string key, Stream content, string contentType, CancellationToken ct = default)
        {
            await s3.PutObjectAsync(new PutObjectRequest
            {
                BucketName = bucket,
                Key = key,
                InputStream = content,
                ContentType = contentType,
                ServerSideEncryptionMethod = ServerSideEncryptionMethod.AES256,
                AutoCloseStream = false
            }, ct);
        }

        public async Task<Stream?> OpenReadAsync(string key, CancellationToken ct = default)
        {
            try
            {
                var response = await s3.GetObjectAsync(bucket, key, ct);
                return response.ResponseStream;
            }
            catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                return null;
            }
        }

        public async Task DeleteAsync(string key, CancellationToken ct = default) =>
            await s3.DeleteObjectAsync(bucket, key, ct);
    }
}
