declare module 'node-webpmux' {
  class Image {
    load(source: Buffer): Promise<void>;
    xmp?: Buffer;
    save(target: null): Promise<Buffer>;
  }

  const webp: { Image: typeof Image };
  export default webp;
}
