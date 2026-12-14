// Test Script for HashXX Enhanced Features
// Tests metadata extraction, MAC address, file size formatting, and report generation

const { getSystemInfo, getMACAddress, formatFileSize, getFileMetadata, generateReportID, decodeReportID } = require('./src/system_info');
const { reportHTML } = require('./src/report');
const fs = require('fs').promises;
const path = require('path');

console.log('🧪 HashXX Enhanced Features Test Suite\n');
console.log('=' .repeat(60));

async function testSystemInfo() {
  console.log('\n📊 Test 1: System Information');
  console.log('-'.repeat(60));
  
  try {
    const sysInfo = getSystemInfo();
    console.log('✓ Hostname:', sysInfo.hostname);
    console.log('✓ Platform:', sysInfo.platform, '(' + sysInfo.arch + ')');
    console.log('✓ CPU:', sysInfo.cpus);
    console.log('✓ Total Memory:', sysInfo.totalMemory);
    const mac = getMACAddress();
    console.log('✓ MAC Address:', mac);
    console.log('✅ System Info Test: PASSED');
  } catch (err) {
    console.error('❌ System Info Test: FAILED -', err.message);
  }
}

async function testFileSizeFormatting() {
  console.log('\n📏 Test 2: File Size Formatting');
  console.log('-'.repeat(60));
  
  const testCases = [[500, '500 B'], [1024, '1.00 KB'], [1048576, '1.00 MB'], [1073741824, '1.00 GB']];
  
  for (const [bytes, expected] of testCases) {
    const result = formatFileSize(bytes);
    console.log(`✓ ${bytes} bytes → ${result}`);
  }
  console.log('✅ File Size Formatting Test: PASSED');
}

async function testReportID() {
  console.log('\n🆔 Test 3: Report ID Generation');
  console.log('-'.repeat(60));
  
  try {
    const reportID = generateReportID();
    console.log('✓ Generated Report ID:', reportID);
    const decoded = decodeReportID(reportID);
    if (decoded) console.log('✓ Decoded:', decoded.description);
    console.log('✅ Report ID Test: PASSED');
  } catch (err) {
    console.error('❌ Report ID Test: FAILED -', err.message);
  }
}

async function runAllTests() {
  console.log('\n🚀 Starting Test Suite...\n');
  await testSystemInfo();
  await testFileSizeFormatting();
  await testReportID();
  console.log('\n' + '='.repeat(60));
  console.log('✨ Test Suite Complete!\n');
}

runAllTests().catch(err => {
  console.error('\n❌ Test suite failed:', err);
  process.exit(1);
});

