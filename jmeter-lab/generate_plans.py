# -*- coding: utf-8 -*-
"""按实验任务书生成各阶段 JMeter 测试计划（JMX）。

每个阶段都是一份结构完整、只差参数/开关的计划，便于在 GUI 里直接打开截图，
也便于换实名后一键重生成。
"""

import argparse
import os
from xml.sax.saxutils import escape

HERE = os.path.dirname(os.path.abspath(__file__))
PLAN_DIR = os.path.join(HERE, "plans")
RESULT_DIR = os.path.join(HERE, "results")

SAVE_CONFIG = """            <objProp>
              <name>saveConfig</name>
              <value class="SampleSaveConfiguration">
                <time>true</time>
                <latency>true</latency>
                <timestamp>true</timestamp>
                <success>true</success>
                <label>true</label>
                <code>true</code>
                <message>true</message>
                <threadName>true</threadName>
                <dataType>true</dataType>
                <encoding>false</encoding>
                <assertions>true</assertions>
                <subresults>true</subresults>
                <responseData>false</responseData>
                <samplerData>false</samplerData>
                <xml>false</xml>
                <fieldNames>true</fieldNames>
                <responseHeaders>false</responseHeaders>
                <requestHeaders>false</requestHeaders>
                <responseDataOnError>true</responseDataOnError>
                <saveAssertionResultsFailureMessage>true</saveAssertionResultsFailureMessage>
                <assertionsResultsToSave>0</assertionsResultsToSave>
                <bytes>true</bytes>
                <sentBytes>true</sentBytes>
                <url>true</url>
                <threadCounts>true</threadCounts>
                <idleTime>true</idleTime>
                <connectTime>true</connectTime>
              </value>
            </objProp>
"""


def assertion(name, test_field, test_type, pattern):
    return f"""              <ResponseAssertion guiclass="AssertionGui" testclass="ResponseAssertion" testname="{escape(name)}" enabled="true">
                <collectionProp name="Asserion.test_strings">
                  <stringProp name="0">{escape(pattern)}</stringProp>
                </collectionProp>
                <stringProp name="Assertion.custom_message"></stringProp>
                <stringProp name="Assertion.test_field">{test_field}</stringProp>
                <boolProp name="Assertion.assume_success">false</boolProp>
                <intProp name="Assertion.test_type">{test_type}</intProp>
              </ResponseAssertion>
              <hashTree/>
"""


def build(plan_name, wd_literal, wd_variable, threads, ramp, loops,
          use_udv, use_assert, assert_text, vrt_enabled, agg_file):
    # 参数值：未参数化时直接写 JMeter，参数化后写 ${wd}
    wd_value = "${wd}" if wd_variable else wd_literal

    udv = ""
    if use_udv:
        udv = f"""        <Arguments guiclass="ArgumentsPanel" testclass="Arguments" testname="用户定义的变量" enabled="true">
          <collectionProp name="Arguments.arguments">
            <elementProp name="wd" elementType="Argument">
              <stringProp name="Argument.name">wd</stringProp>
              <stringProp name="Argument.value">{escape(wd_literal)}</stringProp>
              <stringProp name="Argument.metadata">=</stringProp>
            </elementProp>
          </collectionProp>
        </Arguments>
        <hashTree/>
"""

    asserts = ""
    if use_assert:
        asserts = (
            assertion("HTTP 状态码检查", "Assertion.response_code", 8, "200")
            + assertion("搜索词检查", "Assertion.response_data", 16, assert_text)
        )

    vrt = "true" if vrt_enabled else "false"
    agg_extra = f'          <stringProp name="filename">{escape(agg_file)}</stringProp>\n' if agg_file else '          <stringProp name="filename"></stringProp>\n'

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">
  <hashTree>
    <TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="{escape(plan_name)}" enabled="true">
      <stringProp name="TestPlan.comments">软件测试课程实验：基于 JMeter 的接口性能测试</stringProp>
      <boolProp name="TestPlan.functional_mode">false</boolProp>
      <boolProp name="TestPlan.serialize_threadgroups">false</boolProp>
      <elementProp name="TestPlan.user_defined_variables" elementType="Arguments" guiclass="ArgumentsPanel" testclass="Arguments" testname="用户定义的变量" enabled="true">
        <collectionProp name="Arguments.arguments"/>
      </elementProp>
      <stringProp name="TestPlan.user_define_classpath"></stringProp>
    </TestPlan>
    <hashTree>
      <ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="线程组" enabled="true">
        <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
        <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="循环控制器" enabled="true">
          <boolProp name="LoopController.continue_forever">false</boolProp>
          <stringProp name="LoopController.loops">{loops}</stringProp>
        </elementProp>
        <stringProp name="ThreadGroup.num_threads">{threads}</stringProp>
        <stringProp name="ThreadGroup.ramp_time">{ramp}</stringProp>
        <boolProp name="ThreadGroup.scheduler">false</boolProp>
        <stringProp name="ThreadGroup.duration"></stringProp>
        <stringProp name="ThreadGroup.delay"></stringProp>
        <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
      </ThreadGroup>
      <hashTree>
{udv}        <HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="搜索接口" enabled="true">
          <elementProp name="HTTPsampler.Arguments" elementType="Arguments" guiclass="HTTPArgumentsPanel" testclass="Arguments" testname="用户参数" enabled="true">
            <collectionProp name="Arguments.arguments">
              <elementProp name="wd" elementType="HTTPArgument">
                <boolProp name="HTTPArgument.always_encode">true</boolProp>
                <stringProp name="Argument.value">{escape(wd_value)}</stringProp>
                <stringProp name="Argument.metadata">=</stringProp>
                <boolProp name="HTTPArgument.use_equals">true</boolProp>
                <stringProp name="Argument.name">wd</stringProp>
              </elementProp>
            </collectionProp>
          </elementProp>
          <stringProp name="HTTPSampler.domain">127.0.0.1</stringProp>
          <stringProp name="HTTPSampler.port">8088</stringProp>
          <stringProp name="HTTPSampler.protocol">http</stringProp>
          <stringProp name="HTTPSampler.contentEncoding">UTF-8</stringProp>
          <stringProp name="HTTPSampler.path">/s</stringProp>
          <stringProp name="HTTPSampler.method">GET</stringProp>
          <boolProp name="HTTPSampler.follow_redirects">true</boolProp>
          <boolProp name="HTTPSampler.auto_redirects">false</boolProp>
          <boolProp name="HTTPSampler.use_keepalive">true</boolProp>
          <boolProp name="HTTPSampler.DO_MULTIPART_POST">false</boolProp>
          <stringProp name="HTTPSampler.embedded_url_re"></stringProp>
          <stringProp name="HTTPSampler.connect_timeout"></stringProp>
          <stringProp name="HTTPSampler.response_timeout"></stringProp>
        </HTTPSamplerProxy>
        <hashTree>
{asserts}        </hashTree>
        <ResultCollector guiclass="ViewResultsFullVisualizer" testclass="ResultCollector" testname="查看结果树" enabled="{vrt}">
          <boolProp name="ResultCollector.error_logging">false</boolProp>
{SAVE_CONFIG}          <stringProp name="filename"></stringProp>
        </ResultCollector>
        <hashTree/>
        <ResultCollector guiclass="AssertionVisualizer" testclass="ResultCollector" testname="断言结果" enabled="true">
          <boolProp name="ResultCollector.error_logging">false</boolProp>
{SAVE_CONFIG}          <stringProp name="filename"></stringProp>
        </ResultCollector>
        <hashTree/>
        <ResultCollector guiclass="StatVisualizer" testclass="ResultCollector" testname="聚合报告" enabled="true">
          <boolProp name="ResultCollector.error_logging">false</boolProp>
{SAVE_CONFIG}{agg_extra}        </ResultCollector>
        <hashTree/>
      </hashTree>
    </hashTree>
  </hashTree>
</jmeterTestPlan>
"""


STAGES = {
    # name: dict(...)
    "s1-task234": dict(plan_name="{id}-JMeter性能测试", wd_literal="JMeter", wd_variable=False,
                       threads=1, ramp=1, loops=1, use_udv=False, use_assert=False,
                       assert_text="${wd}", vrt_enabled=True, agg_file=""),
    "s2-param-jmeter": dict(plan_name="{id}-JMeter性能测试", wd_literal="JMeter", wd_variable=True,
                            threads=1, ramp=1, loops=1, use_udv=True, use_assert=False,
                            assert_text="${wd}", vrt_enabled=True, agg_file=""),
    "s2-param-postman": dict(plan_name="{id}-JMeter性能测试", wd_literal="Postman", wd_variable=True,
                             threads=1, ramp=1, loops=1, use_udv=True, use_assert=False,
                             assert_text="${wd}", vrt_enabled=True, agg_file=""),
    "s2-param-selenium": dict(plan_name="{id}-JMeter性能测试", wd_literal="Selenium", wd_variable=True,
                              threads=1, ramp=1, loops=1, use_udv=True, use_assert=False,
                              assert_text="${wd}", vrt_enabled=True, agg_file=""),
    "s3-assert-ok": dict(plan_name="{id}-JMeter性能测试", wd_literal="JMeter", wd_variable=True,
                         threads=1, ramp=1, loops=1, use_udv=True, use_assert=True,
                         assert_text="${wd}", vrt_enabled=True, agg_file=""),
    "s4-assert-fail": dict(plan_name="{id}-JMeter性能测试", wd_literal="JMeter", wd_variable=True,
                           threads=1, ramp=1, loops=1, use_udv=True, use_assert=True,
                           assert_text="NEVER_MATCH_12345", vrt_enabled=True, agg_file=""),
    "s5-exp1": dict(plan_name="{id}-JMeter性能测试", wd_literal="JMeter", wd_variable=True,
                    threads=1, ramp=5, loops=10, use_udv=True, use_assert=True,
                    assert_text="${wd}", vrt_enabled=False, agg_file="{result}/exp1.jtl"),
    "s6-exp2": dict(plan_name="{id}-JMeter性能测试", wd_literal="JMeter", wd_variable=True,
                    threads=10, ramp=5, loops=10, use_udv=True, use_assert=True,
                    assert_text="${wd}", vrt_enabled=False, agg_file="{result}/exp2.jtl"),
    "s7-exp3": dict(plan_name="{id}-JMeter性能测试", wd_literal="JMeter", wd_variable=True,
                    threads=20, ramp=5, loops=10, use_udv=True, use_assert=True,
                    assert_text="${wd}", vrt_enabled=False, agg_file="{result}/exp3.jtl"),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--identity", default="软件工程25-7班-易伯淳", help="班级-姓名")
    ap.add_argument("--outdir", default=PLAN_DIR)
    args = ap.parse_args()
    os.makedirs(args.outdir, exist_ok=True)
    os.makedirs(RESULT_DIR, exist_ok=True)
    for name, cfg in STAGES.items():
        cfg = dict(cfg)
        cfg["plan_name"] = cfg["plan_name"].format(id=args.identity)
        cfg["agg_file"] = cfg["agg_file"].format(result=RESULT_DIR)
        xml = build(**cfg)
        path = os.path.join(args.outdir, f"{name}.jmx")
        with open(path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(xml)
        print("written", path)


if __name__ == "__main__":
    main()
