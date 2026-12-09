import { Controller, Get, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';
import { Public } from '../auth/auth.guard';
import { CurrentPrincipal } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { PublicCache } from '../common/http/public-cache.decorator';
import { CategoriesService } from './categories.service';
import { PartsService } from './parts.service';
import { RobotModelsService } from './robot-models.service';

const limitQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) });

/**
 * 7.1 공개 카탈로그. 인증 없이 열리지만 Bearer 가 있으면 principal 을 해석해
 * ORG 가시성 부품도 소속원에게는 보여 준다 (AuthGuard 는 @Public 에서도 토큰을 파싱한다).
 */
@Public()
@Controller()
export class PublicCatalogController {
  constructor(private readonly categories: CategoriesService, private readonly parts: PartsService, private readonly robots: RobotModelsService) {}

  @Get('categories')
  @PublicCache(300)
  categoriesTree() {
    return this.categories.tree();
  }

  @Get('parts/:partNumber')
  getPart(@Param('partNumber') partNumber: string, @CurrentPrincipal() p: Principal | undefined) {
    return this.parts.getByPartNumber(partNumber, p);
  }

  @Get('parts/:partNumber/robots')
  robotsForPart(@Param('partNumber') partNumber: string, @CurrentPrincipal() p: Principal | undefined) {
    return this.parts.robotsForPart(partNumber, p);
  }

  @Get('robot-models')
  @PublicCache(60)
  listRobotModels(@Query(new ZodValidationPipe(limitQuery)) q: z.infer<typeof limitQuery>) {
    return this.robots.listPublic(q.limit);
  }

  @Get('robot-models/:slug')
  getRobotModel(@Param('slug') slug: string, @CurrentPrincipal() p: Principal | undefined) {
    return this.robots.getBySlug(slug, p);
  }

  @Get('documents/:id/url')
  documentUrl(@Param('id') id: string, @CurrentPrincipal() p: Principal | undefined) {
    return this.parts.documentUrl(id, p);
  }
}
