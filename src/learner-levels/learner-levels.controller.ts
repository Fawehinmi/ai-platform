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
import { LearnerLevelsService } from './learner-levels.service';
import { CreateLearnerLevelDto, UpdateLearnerLevelDto } from './learner-levels.dto';
import { AuthGuard } from 'src/auth/auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { UserRole } from 'src/users/users.schema';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/learner-levels')
export class LearnerLevelsController {
    constructor(private readonly levelsService: LearnerLevelsService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findAll() {
        return this.levelsService.findAll();
    }

    @Get(':id')
    @HttpCode(HttpStatus.OK)
    findOne(@Param('id') id: string) {
        return this.levelsService.findOne(id);
    }

    @Post()
    @HttpCode(HttpStatus.CREATED)
    create(@Body() dto: CreateLearnerLevelDto) {
        return this.levelsService.create(dto);
    }

    @Patch(':id')
    @HttpCode(HttpStatus.OK)
    update(@Param('id') id: string, @Body() dto: UpdateLearnerLevelDto) {
        return this.levelsService.update(id, dto);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(@Param('id') id: string) {
        return this.levelsService.remove(id);
    }
}
