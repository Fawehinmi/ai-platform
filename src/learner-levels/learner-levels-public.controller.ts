import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { LearnerLevelsService } from './learner-levels.service';

/**
 * Public controller - no auth required.
 * Used during onboarding so new users can browse available levels.
 */
@Controller('learner-levels')
export class PublicLearnerLevelsController {
    constructor(private readonly levelsService: LearnerLevelsService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findAll() {
        return this.levelsService.findAllActive();
    }
}
