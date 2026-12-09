import { applyDecorators, Header } from '@nestjs/common';

export const PublicCache = (seconds: number, swr = 86_400) =>
  applyDecorators(Header('Cache-Control', `public, max-age=${seconds}, s-maxage=${seconds}, stale-while-revalidate=${swr}`));
