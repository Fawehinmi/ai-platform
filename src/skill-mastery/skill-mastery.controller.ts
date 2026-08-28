import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Post,
    UseGuards,
} from '@nestjs/common';
import { SkillMasteryService } from './skill-mastery.service';
import { MasterySource } from './learner-skill-mastery.schema';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../users/users.schema';
import { IsMongoId, IsNotEmpty } from 'class-validator';

class GrantSkillDto {
    @IsMongoId()
    @IsNotEmpty()
    skillId: string;
}

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/learners/:learnerId/mastery')
export class SkillMasteryController {
    constructor(private readonly masteryService: SkillMasteryService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    getMastery(@Param('learnerId') learnerId: string) {
        return this.masteryService.getMasteryForLearner(learnerId);
    }

    @Post()
    @HttpCode(HttpStatus.CREATED)
    grantSkill(@Param('learnerId') learnerId: string, @Body() dto: GrantSkillDto) {
        return this.masteryService.grantSkill(learnerId, dto.skillId, {
            source: MasterySource.MANUAL,
        });
    }

    @Delete(':skillId')
    @HttpCode(HttpStatus.NO_CONTENT)
    revokeSkill(
        @Param('learnerId') learnerId: string,
        @Param('skillId') skillId: string,
    ) {
        return this.masteryService.revokeSkill(learnerId, skillId);
    }
}
