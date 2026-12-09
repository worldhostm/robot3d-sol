import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';
import {
  categoryUpsertSchema,
  cursorQuerySchema,
  partCompatSchema,
  partDocumentCreateSchema,
  partModelPatchSchema,
  partModelUpsertSchema,
  robotModelUpsertSchema,
  type CategoryUpsertInput,
  type PartDocumentCreateInput,
  type PartModelUpsertInput,
  type RobotModelUpsertInput,
} from '@robolens/shared';
import { PlatformAdmin } from '../auth/auth.guard';
import { CurrentUserId } from '../auth/decorators';
import { CategoriesService } from './categories.service';
import { PartsService } from './parts.service';
import { RobotModelsService } from './robot-models.service';

const listQuery = cursorQuerySchema.extend({ search: z.string().trim().max(80).optional(), categoryId: z.uuid().optional() });

/** 7.1 관리(카탈로그): 플랫폼 관리자 전용 */
@PlatformAdmin()
@Controller('admin')
export class AdminCatalogController {
  constructor(private readonly categories: CategoriesService, private readonly parts: PartsService, private readonly robots: RobotModelsService) {}

  // ---- 분류 ----
  @Get('categories')
  categoriesList() {
    return this.categories.tree();
  }
  @Post('categories')
  createCategory(@CurrentUserId() actor: string, @Body(new ZodValidationPipe(categoryUpsertSchema)) body: CategoryUpsertInput) {
    return this.categories.create(actor, body);
  }
  @Patch('categories/:id')
  patchCategory(@CurrentUserId() actor: string, @Param('id') id: string, @Body(new ZodValidationPipe(categoryUpsertSchema.partial())) body: Partial<CategoryUpsertInput>) {
    return this.categories.update(actor, id, body);
  }
  @Delete('categories/:id')
  @HttpCode(204)
  deleteCategory(@CurrentUserId() actor: string, @Param('id') id: string) {
    return this.categories.remove(actor, id);
  }

  // ---- 부품 ----
  @Get('parts')
  listParts(@Query(new ZodValidationPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.parts.listAdmin(q);
  }
  @Post('parts')
  createPart(@CurrentUserId() actor: string, @Body(new ZodValidationPipe(partModelUpsertSchema)) body: PartModelUpsertInput) {
    return this.parts.create(actor, body);
  }
  @Get('parts/:id')
  getPart(@Param('id') id: string) {
    return this.parts.getById(id);
  }
  @Patch('parts/:id')
  patchPart(@CurrentUserId() actor: string, @Param('id') id: string, @Body(new ZodValidationPipe(partModelPatchSchema)) body: z.infer<typeof partModelPatchSchema>) {
    return this.parts.patch(actor, id, body);
  }
  @Delete('parts/:id')
  @HttpCode(204)
  deletePart(@CurrentUserId() actor: string, @Param('id') id: string) {
    return this.parts.remove(actor, id);
  }
  @Post('parts/:id/documents')
  addDocument(@CurrentUserId() actor: string, @Param('id') id: string, @Body(new ZodValidationPipe(partDocumentCreateSchema)) body: PartDocumentCreateInput) {
    return this.parts.addDocument(actor, id, body);
  }
  @Delete('parts/:id/documents/:docId')
  @HttpCode(204)
  removeDocument(@CurrentUserId() actor: string, @Param('id') id: string, @Param('docId') docId: string) {
    return this.parts.removeDocument(actor, id, docId);
  }
  @Post('parts/:id/compat')
  addCompat(@CurrentUserId() actor: string, @Param('id') id: string, @Body(new ZodValidationPipe(partCompatSchema)) body: z.infer<typeof partCompatSchema>) {
    return this.parts.addCompat(actor, id, body);
  }
  @Delete('parts/:id/compat/:compatId')
  @HttpCode(204)
  removeCompat(@CurrentUserId() actor: string, @Param('id') id: string, @Param('compatId') compatId: string) {
    return this.parts.removeCompat(actor, id, compatId);
  }

  // ---- 로봇 모델 ----
  @Get('models')
  listModels() {
    return this.robots.listAdmin();
  }
  @Post('models')
  createModel(@CurrentUserId() actor: string, @Body(new ZodValidationPipe(robotModelUpsertSchema)) body: RobotModelUpsertInput) {
    return this.robots.create(actor, body);
  }
  @Patch('models/:id')
  patchModel(@CurrentUserId() actor: string, @Param('id') id: string, @Body(new ZodValidationPipe(robotModelUpsertSchema.partial())) body: Partial<RobotModelUpsertInput>) {
    return this.robots.patch(actor, id, body);
  }
}
