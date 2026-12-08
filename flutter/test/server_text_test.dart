import 'package:flutter_test/flutter_test.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/ui.dart';

void main() {
  test('known server messages come out in Arabic, unknown stay as written', () {
    I18n.i.ar = true;
    expect(serverText('Class not found'), 'لم يتم العثور على الفصل');
    expect(serverText('Date of birth is invalid'), 'تاريخ الميلاد غير صالح');
    expect(serverText('date of birth is invalid'), 'تاريخ الميلاد غير صالح');
    expect(serverText('Date of birth looks wrong'), 'تاريخ الميلاد غير صحيح');
    expect(serverText('Gender is required'), 'الجنس مطلوب');
    expect(serverText('Not found'), 'غير موجود');
    expect(serverText('Server error'), 'حدث خطأ في الخادم');
    expect(serverText('Your role cannot do this'), 'دورك لا يسمح بهذا الإجراء');
    expect(serverText('Something else entirely'), 'Something else entirely');
    expect(serverText('Zzz is invalid'), 'Zzz is invalid');
    I18n.i.ar = false;
    expect(serverText('Class not found'), 'Class not found');
    I18n.i.ar = true;
  });
}
