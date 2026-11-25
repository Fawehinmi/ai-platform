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
    Put,
    UseGuards,
} from '@nestjs/common';
import { SkillsService } from './skills.service';
import { CreateSkillDto, UpdateSkillDto, UpdateSkillRelationshipsDto } from './skills.dto';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../users/users.schema';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/skills')
export class SkillsController {
    constructor(private readonly skillsService: SkillsService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findAll() {
        return this.skillsService.findAll();
    }

    @Get(':skillId/relationships')
    @HttpCode(HttpStatus.OK)
    async getRelationships(@Param('skillId') skillId: string) {
        const skill = await this.skillsService.findOne(skillId);
        const allSkills = await this.skillsService.findAll();
        return {
            skill,
            availableSkills: allSkills.filter((s) => s._id.toString() !== skillId),
        };
    }

    @Put(':skillId/relationships')
    @HttpCode(HttpStatus.OK)
    updateRelationships(
        @Param('skillId') skillId: string,
        @Body() dto: UpdateSkillRelationshipsDto,
    ) {
        return this.skillsService.updateRelationships(skillId, dto.impliesSkills);
    }

    @Get(':skillId')
    @HttpCode(HttpStatus.OK)
    findOne(@Param('skillId') skillId: string) {
        return this.skillsService.findOne(skillId);
    }

    @Post()
    @HttpCode(HttpStatus.CREATED)
    create(@Body() dto: CreateSkillDto) {
        return this.skillsService.create(dto);
    }

    @Patch(':skillId')
    @HttpCode(HttpStatus.OK)
    update(@Param('skillId') skillId: string, @Body() dto: UpdateSkillDto) {
        return this.skillsService.update(skillId, dto);
    }

    @Delete(':skillId')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(@Param('skillId') skillId: string) {
        return this.skillsService.remove(skillId);
    }
}
