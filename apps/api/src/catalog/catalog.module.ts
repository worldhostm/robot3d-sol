import { Module } from '@nestjs/common';
import { AdminCatalogController } from './admin-catalog.controller';
import { CategoriesService } from './categories.service';
import { PartsService } from './parts.service';
import { PublicCatalogController } from './public-catalog.controller';
import { RobotModelsService } from './robot-models.service';

@Module({
  controllers: [AdminCatalogController, PublicCatalogController],
  providers: [CategoriesService, PartsService, RobotModelsService],
  exports: [CategoriesService, PartsService, RobotModelsService],
})
export class CatalogModule {}
