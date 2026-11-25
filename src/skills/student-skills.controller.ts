import { Controller, Get, HttpCode, HttpStatus, Param, UseGuards } from '@nestjs/common';
import { SkillsService } from './skills.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('skills')
export class StudentSkillsController {
    constructor(private readonly skillsService: SkillsService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findAll() {
        return this.skillsService.findAll();
    }

    @Get(':skillId')
    @HttpCode(HttpStatus.OK)
    findOne(@Param('skillId') skillId: string) {
        return this.skillsService.findOne(skillId);
    }
}
