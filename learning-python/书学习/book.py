# name = "ada loveplace"
# print(name.upper())

# first_name = "ada"
# last_name = "loveplace"
# full_name = f"{first_name} {last_name}"
# print(f"Hello, {full_name.title()}!")
# 删除空白
# favorite_language = "python "
# favorite_language = (
#     favorite_language.rstrip()
# )  # 删除右处 .lstrip()删除左处空格.strip()删除两边空格
# print(favorite_language.rstrip())
# print(favorite_language)

# 删除前缀
# url = "https://www.python.org"
# url = url.removeprefix("https://")
# print(url)
# simple_url = url.removeprefix("https://www.") #重新定义恢复前缀
# print(simple_url)
# 下划线分组不影响python的数值计算
# universe_age = 14_000_000_000
# print(universe_age)
# 给多个变量赋值
# x, y, z = 0, 0, 0

# 常量constant,定义时要全部大写，表示不变的值
# MAX_CONNECTIONS = 5000
# 有时间可以在powershell中使用python -m this查看python之禅

# 列表
bicycles = ["trek", "cannondale", "redline", "specialized"]
# print(bicycles[0].title())
# print(bicycles[1].title())
# print(bicycles[2].title())
# print(bicycles[3].title())
# print(bicycles[-1].title())
# print(bicycles[-2].title())
# print(bicycles[-3].title())
# print(bicycles[-4].title())
# message = f"My first bicycle was a {bicycles[0].title()}."
# print(message)

# names = ["ada", "loveplace", "python"]
# greeting = f"Hello, {names[1].title()}!"
# print(greeting)

# 添加列表元素
# motorcycles = ["honda", "yamaha", "suzuki"]
# motorcycles.append("ducati")  # 在列表末尾添加元素
# print(motorcycles)

# 插入列表元素
# motorcycles = ["honda", "yamaha", "suzuki"]
# motorcycles.insert(0, "ducati")  # 在列表指定位置添加元素
# print(motorcycles)

# 删除列表元素
# motorcycles = ["honda", "yamaha", "suzuki"]
# del motorcycles[0]  # 删除指定位置的元素
# print(motorcycles)

# pop()方法删除列表末尾的元素，并且可以接收一个索引参数，删除指定位置的元素
# motorcycles = ["honda", "yamaha", "suzuki"]
# popped_motorcycle = motorcycles.pop()  # 删除末尾元素
# print(motorcycles)
# print(popped_motorcycle)
# pop()里面加值可以删除指定位置的元素

# 不知道值的位置但是到知道值的内容，可以使用remove()方法删除指定内容的元素
# motorcycles = ["honda", "yamaha", "suzuki"]
# motorcycles.remove("honda")
# print(motorcycles)
# 使用 remove() 从列表中删除元素后，也可继续使用它的值
# motorcycles = ["honda", "yamaha", "suzuki", "ducati"]
# too_expensive = "ducati"
# motorcycles.remove(too_expensive)
# print(motorcycles)
# print(f"\nA {too_expensive.title()} is too expensive for me.")

# 管理列表
cars = ["bmw", "audi", "toyota", "subaru"]
# cars.sort()  # 按字母顺序排序(永久改变列表元素的顺序)
# print(cars)
# cars.sort(reverse=True) #字母相反方向顺序排列
# print(cars)
# sorted()函数对列表进行临时排序，不会改变列表元素的顺序
# print("here is the original list:")
# print(cars)
# print("\nhere is the sorted list:")
# print(sorted(cars))
# print("\nhere is the original list again:")
# print(cars)
# sorted()函数也可以使用reverse=True参数进行反向排序
# 以上都是小写字母，大写处理比较复杂，但原理大差不差
# 反向打印列表
# cars.reverse()
# print(cars)
# reverse() 不是按与字母顺序相反的顺序排列列表元素，只是反转列表元素的排列顺序
# reverse() 方法会永久地修改列表元素的排列顺序，但可随时恢复到原来的排列顺序，只需对列表再次调用 reverse() 即可
# 确定列表长度
# print(len(cars))

# range()函数生成数字列表
# for value in range(1, 5):
# 创建range的list列表
# numbers = list(range(1, 5))
# print(numbers)
# 也可以使用range()函数创建指定间隔的数字列表
# even_numbers = list(range(2, 11, 2))
# print(even_numbers)

# squares = []
# for value in range(1, 11):
#     squares.append(value**2)
# print(squares)

# digits = []
# for value in range(2, 101, 2):
#     digits.append(value)
#     min_value = min(digits)
#     max_value = max(digits)
#     sum_value = sum(digits)
# print(min_value)
# print(max_value)
# print(sum_value)

# 列表推导式
# squares = [value**2 for value in range(1, 11)]
# print(squares)

# slices 切片
players = ["charles", "martina", "michael", "florence", "eli"]
# print(players[0:3])  # 输出列表中索引为0、1、2的元素，索引3的元素不输出
# print(players[-3:-1])  # 输出列表中索引为-3、-2的元素，索引-1的元素不输出

# 复制列表
# my_foods = ["pizza", "falafel", "carrot cake"]
# friend_foods = my_foods[:]  # 使用切片复制列表

# my_foods.append("cannoli")
# friend_foods.append("ice cream")

# print("My favorite foods are:")
# print(my_foods)
# print("\nMy friend's favorite foods are:")
# print(friend_foods)


# tuples 元组
