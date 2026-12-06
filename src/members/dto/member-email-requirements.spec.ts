import { validateSync } from 'class-validator';
import { MemberCategory } from '../../../generated/prisma/client';
import { CreateMemberDto } from './create-member.dto';
import { UpdateMemberDto } from './update-member.dto';

describe('Member email requirements', () => {
  const validCreateMember = () =>
    Object.assign(new CreateMemberDto(), {
      category: MemberCategory.STUDENT,
      registrationNumber: 'KSU/2026/0001',
      yearOfStudy: 1,
      programme: 'BSc Human Resource Management',
      faculty: 'Business',
      department: 'Human Resource Management',
      firstName: 'Test',
      lastName: 'Member',
    });

  it('requires a valid email when creating a member', () => {
    const errors = validateSync(validCreateMember());

    expect(errors.some((error) => error.property === 'email')).toBe(true);
  });

  it('rejects malformed email when creating a member', () => {
    const dto = Object.assign(validCreateMember(), {
      email: 'not-an-email',
    });

    const errors = validateSync(dto);

    expect(errors.some((error) => error.property === 'email')).toBe(true);
  });

  it('does not allow an update to clear the required email address', () => {
    const dto = Object.assign(new UpdateMemberDto(), {
      email: null,
    });

    const errors = validateSync(dto);

    expect(errors.some((error) => error.property === 'email')).toBe(true);
  });
});
