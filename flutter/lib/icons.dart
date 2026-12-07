import 'package:flutter/material.dart';

/// One icon per destination, the same in the bar, the sheet and the domain page.
const navIcons = <String, IconData>{
  '': Icons.home_outlined,
  'portal': Icons.family_restroom_outlined,
  'bi': Icons.insights_outlined,
  'students': Icons.groups_outlined,
  'admissions': Icons.how_to_reg_outlined,
  'attendance': Icons.fact_check_outlined,
  'grades': Icons.grade_outlined,
  'library': Icons.local_library_outlined,
  'mylib': Icons.local_library_outlined,
  'events': Icons.event_outlined,
  'smartid': Icons.badge_outlined,
  'comms': Icons.campaign_outlined,
  'chat': Icons.chat_bubble_outline,
  'clinic': Icons.medical_services_outlined,
  'cafeteria': Icons.restaurant_outlined,
  'transport': Icons.directions_bus_outlined,
  'inventory': Icons.inventory_2_outlined,
  'procure': Icons.shopping_cart_outlined,
  'questions': Icons.quiz_outlined,
  'myexams': Icons.edit_note_outlined,
  'lms': Icons.menu_book_outlined,
  'lmsstats': Icons.bar_chart_outlined,
  'myhw': Icons.assignment_outlined,
  'homework': Icons.assignment_outlined,
  'teacher': Icons.cast_for_education_outlined,
  'timetable': Icons.calendar_view_week_outlined,
  'hr': Icons.work_outline,
  'office': Icons.apartment_outlined,
  'fees': Icons.payments_outlined,
  'academics': Icons.school_outlined,
  'admin': Icons.admin_panel_settings_outlined,
  'account': Icons.person_outline,
};

IconData navIcon(String route) => navIcons[route] ?? Icons.apps;

/// A domain shows the grid icon when it opens a page, and the same icon as its
/// first destination when it is a direct row.
const domainIcons = <String, IconData>{
  'family': Icons.family_restroom_outlined,
  'students': Icons.groups_outlined,
  'study': Icons.school_outlined,
  'money': Icons.payments_outlined,
  'ops': Icons.inventory_2_outlined,
  'comms': Icons.campaign_outlined,
  'admin': Icons.admin_panel_settings_outlined,
};

IconData domainIcon(String key) => domainIcons[key] ?? Icons.apps;
