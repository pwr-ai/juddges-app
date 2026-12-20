// Build-time stand-in for @aws-sdk/client-s3, aliased in next.config.ts.
// unzipper's S3 reader is the only importer and the app never calls it.
function unavailable() {
  throw new Error("@aws-sdk/client-s3 is not bundled in this app");
}

module.exports = {
  GetObjectCommand: unavailable,
  HeadObjectCommand: unavailable,
};
