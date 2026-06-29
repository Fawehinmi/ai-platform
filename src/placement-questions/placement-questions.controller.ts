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
    Query,
    UseGuards,
} from '@nestjs/common';
import { PlacementQuestionsService } from './placement-questions.service';
import {
    CreatePlacementQuestionDto,
    GenerateQuestionsDto,
    UpdatePlacementQuestionDto,
} from './placement-questions.dto';
import { AuthGuard } from 'src/auth/auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { UserRole } from 'src/users/users.schema';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/placement-questions')
export class PlacementQuestionsController {
    constructor(private readonly questionsService: PlacementQuestionsService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findByLevel(@Query('levelId') levelId: string) {
        return this.questionsService.findByLevel(levelId);
    }

    @Post()
    @HttpCode(HttpStatus.CREATED)
    create(@Body() dto: CreatePlacementQuestionDto) {
        return this.questionsService.create(dto);
    }

    @Post('generate')
    @HttpCode(HttpStatus.CREATED)
    generate(@Body() dto: GenerateQuestionsDto) {
        return this.questionsService.generate(dto);
    }

    @Patch(':id')
    @HttpCode(HttpStatus.OK)
    update(@Param('id') id: string, @Body() dto: UpdatePlacementQuestionDto) {
        return this.questionsService.update(id, dto);
    }

    @Patch(':id/activate')
    @HttpCode(HttpStatus.OK)
    activate(@Param('id') id: string) {
        return this.questionsService.activate(id);
    }

    @Patch(':id/deactivate')
    @HttpCode(HttpStatus.OK)
    deactivate(@Param('id') id: string) {
        return this.questionsService.deactivate(id);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(@Param('id') id: string) {
        return this.questionsService.remove(id);
    }
}
