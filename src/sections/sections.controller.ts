import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Patch,
    Post,
    UseGuards,
} from '@nestjs/common';
import { SectionsService } from './sections.service';
import { CreateSectionDto, UpdateSectionDto, ReorderSectionsDto } from './sections.dto';
import { AuthGuard } from 'src/auth/auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { UserRole } from 'src/users/users.schema';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class SectionsController {
    constructor(private readonly sectionsService: SectionsService) {}

    // GET /admin/courses/:courseId/sections
    @Get('courses/:courseId/sections')
    @HttpCode(HttpStatus.OK)
    findByCourse(@Param('courseId') courseId: string) {
        return this.sectionsService.findByCourse(courseId);
    }

    // POST /admin/courses/:courseId/sections
    @Post('courses/:courseId/sections')
    @HttpCode(HttpStatus.CREATED)
    create(@Param('courseId') courseId: string, @Body() dto: CreateSectionDto) {
        return this.sectionsService.create(courseId, dto);
    }

    // PATCH /admin/courses/:courseId/sections/reorder
    @Patch('courses/:courseId/sections/reorder')
    @HttpCode(HttpStatus.OK)
    reorder(
        @Param('courseId') courseId: string,
        @Body() dto: ReorderSectionsDto,
    ) {
        return this.sectionsService.reorder(courseId, dto.items);
    }

    // PATCH /admin/sections/:sectionId
    @Patch('sections/:sectionId')
    @HttpCode(HttpStatus.OK)
    update(@Param('sectionId') sectionId: string, @Body() dto: UpdateSectionDto) {
        return this.sectionsService.update(sectionId, dto);
    }

    // DELETE /admin/sections/:sectionId
    @Delete('sections/:sectionId')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(@Param('sectionId') sectionId: string) {
        return this.sectionsService.remove(sectionId);
    }
}
