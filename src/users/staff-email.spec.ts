import { BadRequestException } from '@nestjs/common';
import { UserManagementService } from './user-management.service';
import { UserRole } from './roles';

const { STUDENT, INSTRUCTOR, COORDINATOR, SUPER_ADMIN } = UserRole;
const actor = { sub: '64b000000000000000000001', roles: [SUPER_ADMIN] } as any;

function setup(roles?: UserRole[]) {
  const doc: any = roles && {
    _id: '64b000000000000000000002',
    email: 'ada@example.com',
    roles,
    save: jest.fn(async () => doc),
    toObject: () => doc,
  };
  const model = {
    findOne: () => ({ exec: async () => doc ?? null }),
    findById: () => ({ exec: async () => doc ?? null }),
    create: jest.fn(async (data: any) => ({ _id: '64b000000000000000000003', toObject: () => data, ...data })),
  };
  const mail = new Proxy({}, { get: () => jest.fn(async () => true) });
  const service = new UserManagementService(
    model as any,
    { invalidate: jest.fn() } as any,
    { get: jest.fn(async () => ({})), getSettings: jest.fn(async () => ({})) } as any,
    {} as any,
    mail as any,
    { get: () => 'http://localhost' } as any,
  );
  return { doc, model, service };
}

describe('staff need a separate email from learners', () => {
  const invite = { email: 'ada@example.com', roles: [INSTRUCTOR] } as any;

  it('refuses to invite a learner as staff', async () => {
    const { doc, service } = setup([STUDENT]);
    await expect(service.invite(actor, invite)).rejects.toThrow('Staff need a separate email');
    expect(doc.roles).toEqual([STUDENT]);
    expect(doc.save).not.toHaveBeenCalled();
  });

  it('refuses to change a learner to staff', async () => {
    const { doc, service } = setup([STUDENT]);
    await expect(service.updateRoles(actor, doc._id, [INSTRUCTOR])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateRoles(actor, doc._id, [STUDENT, INSTRUCTOR])).rejects.toBeInstanceOf(BadRequestException);
    expect(doc.save).not.toHaveBeenCalled();
  });

  it('invites a new email as staff', async () => {
    const { model, service } = setup();
    await service.invite(actor, invite);
    expect(model.create).toHaveBeenCalledWith(expect.objectContaining({ roles: [INSTRUCTOR] }));
  });

  it('adds a role to someone who is already staff', async () => {
    const { doc, service } = setup([COORDINATOR]);
    await service.invite(actor, invite);
    expect(doc.roles).toEqual([COORDINATOR, INSTRUCTOR]);
  });

  it('treats an older account with both roles as staff', async () => {
    const { doc, service } = setup([STUDENT, INSTRUCTOR]);
    await service.updateRoles(actor, doc._id, [COORDINATOR]);
    expect(doc.roles).toEqual([COORDINATOR]);
  });
});
