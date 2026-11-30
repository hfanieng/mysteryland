import type { LocalImageService } from 'astro';
import sharpService from 'astro/assets/services/sharp';
import webp from 'node-webpmux';
import { eventPhotoFile, isEventPhotoPath, photoCreditXmp, readPhotoCredit } from './photo-credit.ts';

const creditVersion = '2';

const imageService: LocalImageService = {
  ...sharpService,
  propertiesToHash: ['src', 'width', 'height', 'format', 'quality', 'fit', 'position', 'background', 'photoCreditVersion'],
  async validateOptions(options, config, logger) {
    const validated = await sharpService.validateOptions!(options, config, logger);
    if (validated.format === 'webp' && eventPhotoFile(validated.src)) {
      return { ...validated, photoCreditVersion: creditVersion };
    }
    return validated;
  },
  async getURL(options, config, logger) {
    const url = await sharpService.getURL(options, config, logger);
    return options.photoCreditVersion ? `${url}&photo-credit=${creditVersion}` : url;
  },
  getHTMLAttributes({ photoCreditVersion, ...options }, config, logger) {
    return sharpService.getHTMLAttributes!(options, config, logger);
  },
  async transform(input, options, config, logger) {
    const result = await sharpService.transform(input, options, config, logger);
    const datedDevImage = options.src.startsWith('/@fs/') && isEventPhotoPath(options.src.split('?')[0]);
    if (result.format !== 'webp' || (options.photoCreditVersion !== creditVersion && !datedDevImage)) return result;
    const credit = readPhotoCredit(input);
    if (!credit) return result;

    // Add attribution to the container while preserving Astro's encoded pixels.
    const image = new webp.Image();
    await image.load(Buffer.from(result.data));
    image.xmp = Buffer.from(photoCreditXmp(credit));
    const data = await image.save(null);
    return { ...result, data };
  },
};

export default imageService;
