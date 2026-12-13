# C# 练习区

专用工作区。**不要用 `E:\Git` 当工作区写 C#** —— 那一层下面 `rimworld\backups` 有 81 GB / 20 万个文件，
C# 语言服务器会去扫里面的第三方 mod 源码，越扫越慢。

## 怎么打开

```powershell
code E:\Git\csharp-practice
```

或者 VS Code 里 `文件 → 打开文件夹` 选这个目录。

## 第一课

```powershell
cd E:\Git\csharp-practice
dotnet new console -o 01-hello
cd 01-hello
dotnet run
```

看到 `Hello, World!` 就通了。

## 写 RimWorld mod 时怎么办

mod 工程单独开一个窗口，别和练习混在一起：

```powershell
code E:\Git\rimworld\mods\FirstMod
```
